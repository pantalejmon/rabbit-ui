import { readFileSync } from 'node:fs';
import { chmod, mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ManagementClient,
  detectCapabilities,
  type Capabilities,
  type ConnectionInput,
  type ConnectionSummary,
  type FetchLike,
  type KnownCredential,
  type ManagementAuth,
  parseAmqpUri,
} from '@rabbit-ui/core';
import { Agent, fetch as undiciFetch } from 'undici';
import { connectionConfigSchema, slugify, type ConnectionConfig } from './config.js';
import { amqpUrlWithCredentials } from './events.js';

export class RegistryError extends Error {
  constructor(
    readonly code: 'not_found' | 'conflict' | 'read_only' | 'validation',
    message: string,
  ) {
    super(message);
  }
}

interface Entry {
  config: ConnectionConfig;
  source: 'config' | 'user';
  client?: ManagementClient;
  capabilities?: { value: Capabilities; at: number };
}

const CAPABILITIES_TTL_MS = 60_000;

/**
 * Holds broker connections. Entries from the config file are immutable;
 * entries added in the UI are kept in memory and, when `dataDir` is set,
 * persisted to `<dataDir>/connections.json` (mode 0600 – it holds passwords).
 */
export class ConnectionRegistry {
  private readonly entries = new Map<string, Entry>();
  private readonly file: string | undefined;

  constructor(
    configConnections: ConnectionConfig[],
    private readonly options: { dataDir?: string | undefined; allowEdit: boolean },
  ) {
    for (const c of configConnections) this.entries.set(c.id, { config: c, source: 'config' });
    this.file = options.dataDir ? join(options.dataDir, 'connections.json') : undefined;
    for (const c of this.loadUserConnections()) {
      if (!this.entries.has(c.id)) this.entries.set(c.id, { config: c, source: 'user' });
    }
  }

  get persistent(): boolean {
    return this.file !== undefined;
  }

  list(): ConnectionSummary[] {
    return [...this.entries.values()].map(toSummary);
  }

  get(id: string): ConnectionSummary {
    return toSummary(this.entry(id));
  }

  client(id: string): ManagementClient {
    const e = this.entry(id);
    e.client ??= createClient(e.config);
    return e.client;
  }

  /** Whether writes to this connection are blocked by its own read-only flag. */
  isReadOnly(id: string): boolean {
    return this.entry(id).config.readOnly;
  }

  /**
   * AMQP credentials of all saved connections – lets the shovel editor reference
   * a saved broker without the password ever reaching the browser.
   */
  knownCredentials(): KnownCredential[] {
    const out: KnownCredential[] = [];
    for (const { config: c } of this.entries.values()) {
      if (!c.amqpUrl) continue;
      try {
        const p = parseAmqpUri(c.amqpUrl);
        const username = p.username ?? c.username;
        const password = p.password ?? c.password;
        if (p.host && username && password !== undefined)
          out.push({ host: p.host, port: p.port, username, password });
      } catch {
        /* invalid amqpUrl – ignore */
      }
    }
    return out;
  }

  /** AMQP URL with credentials for the event watcher, when the connection has one. */
  eventsUrl(id: string): string | undefined {
    const c = this.entry(id).config;
    if (!c.amqpUrl) return undefined;
    return amqpUrlWithCredentials(c.amqpUrl, c.username, c.password);
  }

  async capabilities(id: string, refresh = false): Promise<Capabilities> {
    const e = this.entry(id);
    if (!refresh && e.capabilities && Date.now() - e.capabilities.at < CAPABILITIES_TTL_MS) {
      return e.capabilities.value;
    }
    const value = await detectCapabilities(this.client(id));
    e.capabilities = { value, at: Date.now() };
    return value;
  }

  /** Builds a config from UI input; secrets missing in an edit are taken from the existing entry. */
  resolveInput(input: ConnectionInput): ConnectionConfig {
    const existing = input.id ? this.entries.get(input.id)?.config : undefined;
    const auth = input.auth;
    const candidate = {
      id: input.id ?? slugify(input.name),
      name: input.name,
      managementUrl: input.managementUrl,
      amqpUrl: input.amqpUrl || undefined,
      environment: input.environment ?? 'other',
      color: input.color || undefined,
      readOnly: input.readOnly ?? false,
      tls: input.tls,
      username: auth.type === 'basic' ? auth.username : undefined,
      password: auth.type === 'basic' ? (auth.password ?? existing?.password) : undefined,
      token: auth.type === 'bearer' ? (auth.token ?? existing?.token) : undefined,
    };
    const parsed = connectionConfigSchema.safeParse(stripUndefined(candidate));
    if (!parsed.success) {
      throw new RegistryError(
        'validation',
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      );
    }
    try {
      createClient({ ...parsed.data, id: candidate.id }); // validates the URL
    } catch (e) {
      throw new RegistryError('validation', (e as Error).message);
    }
    return { ...parsed.data, id: candidate.id };
  }

  /** A throwaway client for "test connection" before saving. */
  testClient(input: ConnectionInput): ManagementClient {
    return createClient(this.resolveInput(input), { retries: 0, timeoutMs: 8_000 });
  }

  async add(input: ConnectionInput): Promise<ConnectionSummary> {
    this.assertEditable();
    const config = this.resolveInput({
      ...input,
      id: input.id ?? this.uniqueId(slugify(input.name)),
    });
    if (this.entries.has(config.id))
      throw new RegistryError('conflict', `Connection "${config.id}" already exists`);
    this.entries.set(config.id, { config, source: 'user' });
    await this.save();
    return this.get(config.id);
  }

  async update(id: string, input: ConnectionInput): Promise<ConnectionSummary> {
    this.assertEditable();
    const e = this.entry(id);
    if (e.source === 'config') {
      throw new RegistryError(
        'read_only',
        `Connection "${id}" is defined in the config file and cannot be edited here`,
      );
    }
    this.entries.set(id, { config: this.resolveInput({ ...input, id }), source: 'user' });
    await this.save();
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    this.assertEditable();
    const e = this.entry(id);
    if (e.source === 'config') {
      throw new RegistryError(
        'read_only',
        `Connection "${id}" is defined in the config file and cannot be removed here`,
      );
    }
    this.entries.delete(id);
    await this.save();
  }

  private entry(id: string): Entry {
    const e = this.entries.get(id);
    if (!e) throw new RegistryError('not_found', `Unknown connection "${id}"`);
    return e;
  }

  private assertEditable() {
    if (!this.options.allowEdit) {
      throw new RegistryError('read_only', 'Editing connections is disabled on this server');
    }
  }

  private uniqueId(base: string): string {
    let id = base;
    for (let i = 2; this.entries.has(id); i++) id = `${base}-${i}`;
    return id;
  }

  private loadUserConnections(): ConnectionConfig[] {
    if (!this.file) return [];
    let text: string;
    try {
      text = readFileSync(this.file, 'utf8');
    } catch {
      return [];
    }
    const list = JSON.parse(text) as unknown[];
    return list.flatMap((raw) => {
      const r = connectionConfigSchema.safeParse(raw);
      return r.success && r.data.id ? [{ ...r.data, id: r.data.id }] : [];
    });
  }

  private async save() {
    if (!this.file || !this.options.dataDir) return;
    const users = [...this.entries.values()]
      .filter((e) => e.source === 'user')
      .map((e) => e.config);
    await mkdir(this.options.dataDir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(users, null, 2), { mode: 0o600 });
    await rename(tmp, this.file);
    await chmod(this.file, 0o600);
  }
}

function toSummary(e: Entry): ConnectionSummary {
  const c = e.config;
  const auth: ConnectionSummary['auth'] = c.token
    ? { type: 'bearer' }
    : c.username
      ? { type: 'basic', username: c.username }
      : { type: 'none' };
  return stripUndefined({
    id: c.id,
    name: c.name,
    managementUrl: c.managementUrl,
    amqpUrl: c.amqpUrl && redactUrl(c.amqpUrl),
    environment: c.environment,
    color: c.color,
    readOnly: c.readOnly,
    source: e.source,
    auth,
    tls: c.tls && {
      caFile: c.tls.caFile,
      certFile: c.tls.certFile,
      insecureSkipVerify: c.tls.insecureSkipVerify,
      hasClientCert: Boolean(c.tls.certFile && c.tls.keyFile),
    },
  }) as ConnectionSummary;
}

/** Removes the password from an amqp(s):// URL. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.password) u.password = '***';
    return u.toString();
  } catch {
    return url.replace(/:\/\/([^:@/]+):[^@/]+@/, '://$1:***@');
  }
}

function authOf(c: ConnectionConfig): ManagementAuth {
  if (c.token) return { type: 'bearer', token: c.token };
  if (c.username) return { type: 'basic', username: c.username, password: c.password ?? '' };
  return { type: 'none' };
}

function createClient(
  c: ConnectionConfig,
  overrides: { retries?: number; timeoutMs?: number } = {},
): ManagementClient {
  return new ManagementClient({
    url: c.managementUrl,
    auth: authOf(c),
    fetch: tlsFetch(c),
    ...(c.timeoutMs ? { timeoutMs: c.timeoutMs } : {}),
    ...overrides,
  });
}

function tlsFetch(c: ConnectionConfig): FetchLike | undefined {
  const t = c.tls;
  if (!t || (!t.caFile && !t.certFile && !t.insecureSkipVerify)) return undefined;
  const read = (f?: string) => (f ? readFileSync(f) : undefined);
  const dispatcher = new Agent({
    connect: stripUndefined({
      ca: read(t.caFile),
      cert: read(t.certFile),
      key: read(t.keyFile),
      rejectUnauthorized: !t.insecureSkipVerify,
    }),
  });
  return (input, init) =>
    undiciFetch(input, { ...(init as object), dispatcher }) as unknown as Promise<Response>;
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
