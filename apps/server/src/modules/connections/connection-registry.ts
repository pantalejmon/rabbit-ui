import type { ManagementClient } from '@rabbit-ui/core/management/client';
import { detectCapabilities, type Capabilities } from '@rabbit-ui/core/capabilities/capabilities';
import type {
  ConnectionInput,
  ConnectionSummary,
  PrometheusServerInput,
} from '@rabbit-ui/core/connections/contract';
import type { ImportConnectionsResult } from '@rabbit-ui/core/connections/transfer';
import type { KnownCredential } from '@rabbit-ui/core/shovels/secrets';
import { parseAmqpUri } from '@rabbit-ui/core/shovels/amqp-uri';
import type { RequestLogEntry } from '@rabbit-ui/core/platform/requests-contract';
import { brokerScope, type BrokerLogin, type Caller } from '../../platform/auth/caller.js';
import {
  connectionConfigSchema,
  slugify,
  type ConnectionConfig,
  type PrometheusServerConfig,
} from '../../platform/config/config.js';
import { AppError } from '../../platform/http/app-error.js';
import type { RequestLog } from '../../platform/request-log.js';
import { ConnectionStore, type SecretVault } from './connection-store.js';
import { amqpUrlForVhost, amqpUrlWithCredentials, redactUrl } from './connection-urls.js';
import {
  createClient,
  createPrometheusSource,
  type CallObserver,
  type PrometheusSource,
} from './management-client-factory.js';

interface Entry {
  config: ConnectionConfig;
  source: ConnectionSummary['source'];
  /** Keyed by `brokerScope` – one per broker user in `auth.mode: rabbitmq`, else one. */
  clients: Map<string, ManagementClient>;
  capabilities: Map<string, { value: Capabilities; at: number }>;
  /** Made on first use; the same for every caller – it has the connection's own credentials. */
  prometheus?: PrometheusSource;
}

const CAPABILITIES_TTL_MS = 60_000;

const NOT_HERE: Record<Exclude<Entry['source'], 'user'>, string> = {
  config: 'is defined in the config file and cannot be',
  kubernetes: 'is discovered in Kubernetes and cannot be',
};
/** Broker logins cached per connection, at most – the oldest are dropped first. */
const MAX_CACHED_LOGINS = 200;

/** The connection config with the caller's broker login in place of the configured credentials. */
function configFor(config: ConnectionConfig, caller: Caller): ConnectionConfig {
  const login = caller.brokerLogin;
  if (!login) {
    return config;
  }
  const { token: _token, ...rest } = config;
  return { ...rest, username: login.username, password: login.password };
}

function remember<TValue>(cache: Map<string, TValue>, key: string, value: TValue): TValue {
  if (cache.size >= MAX_CACHED_LOGINS) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }
  cache.set(key, value);
  return value;
}

export interface RegistryOptions {
  /** Where connections added in the UI are saved; in memory only when unset. */
  dataDir?: string | undefined;
  allowEdit: boolean;
  /** Encrypts the saved connections (the desktop app's keychain). */
  vault?: SecretVault | undefined;
  /** Where every broker call is recorded for the Requests panel. */
  requestLog?: RequestLog | undefined;
}

/**
 * Holds broker connections. Entries from the config file are immutable; entries added in the UI
 * are kept in memory and, when `dataDir` is set, saved there (`ConnectionStore`).
 */
export class ConnectionRegistry {
  private readonly entries = new Map<string, Entry>();
  private readonly store: ConnectionStore | undefined;
  private unreadable: string | undefined;

  constructor(
    configConnections: ConnectionConfig[],
    private readonly options: RegistryOptions,
  ) {
    for (const configConnection of configConnections) {
      this.entries.set(configConnection.id, newEntry(configConnection, 'config'));
    }
    this.store = options.dataDir ? new ConnectionStore(options.dataDir, options.vault) : undefined;
  }

  /** Adds the connections saved in the UI earlier; once, before the server starts. */
  async loadSaved(): Promise<void> {
    const stored = await this.store?.load();
    this.unreadable = stored?.unreadableFile;
    for (const connection of stored?.connections ?? []) {
      if (!this.entries.has(connection.id)) {
        this.entries.set(connection.id, newEntry(connection, 'user'));
      }
    }
  }

  /** Set when the saved connections could not be read at start (docs/desktop.md). */
  get unreadableFile(): string | undefined {
    return this.unreadable;
  }

  get persistent(): boolean {
    return this.store !== undefined;
  }

  /** How saved connections keep their secrets; `undefined` when nothing is saved. */
  get secretStorage(): 'keychain' | 'file' | undefined {
    if (!this.store) {
      return undefined;
    }
    return this.store.encrypted ? 'keychain' : 'file';
  }

  /** Every connection, as it goes into an export file – not the ones Kubernetes discovery finds. */
  configs(): ConnectionConfig[] {
    return [...this.entries.values()]
      .filter((entry) => entry.source !== 'kubernetes')
      .map((entry) => entry.config);
  }

  list(): ConnectionSummary[] {
    return [...this.entries.values()].map(toSummary);
  }

  get(id: string): ConnectionSummary {
    return toSummary(this.entry(id));
  }

  /** A client acting with the caller's broker login, or with the connection's credentials. */
  client(id: string, caller: Caller): ManagementClient {
    const entry = this.entry(id);
    const key = brokerScope(caller);
    return (
      entry.clients.get(key) ??
      remember(
        entry.clients,
        key,
        createClient(
          configFor(entry.config, caller),
          {},
          this.observer(id, 'management', caller.brokerLogin?.username),
        ),
      )
    );
  }

  /** Where the graph's stats come from besides the management API; the same object until an edit. */
  prometheusSource(id: string): PrometheusSource {
    const entry = this.entry(id);
    entry.prometheus ??= createPrometheusSource(
      entry.config,
      this.observer(id, 'prometheus', undefined),
    );
    return entry.prometheus;
  }

  /** An uncached client for checking a password at sign-in – a wrong one must not be cached. */
  loginClient(id: string, login: BrokerLogin): ManagementClient {
    return createClient(
      configFor(this.entry(id).config, { principal: { name: login.username }, brokerLogin: login }),
      { retries: 0 },
      this.observer(id, 'management', login.username),
    );
  }

  /** Records a client's calls in the requests log, when the server keeps one. */
  private observer(
    id: string,
    service: RequestLogEntry['service'],
    brokerUser: string | undefined,
  ): CallObserver | undefined {
    const log = this.options.requestLog;
    return log && ((call) => log.record(id, service, call, brokerUser));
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
    for (const { config: connection } of this.entries.values()) {
      if (!connection.amqpUrl) {
        continue;
      }
      try {
        const uri = parseAmqpUri(connection.amqpUrl);
        const username = uri.username ?? connection.username;
        const password = uri.password ?? connection.password;
        if (uri.host && username && password !== undefined) {
          out.push({ host: uri.host, port: uri.port, username, password });
        }
      } catch {
        /* invalid amqpUrl – ignore */
      }
    }
    return out;
  }

  /** AMQP URL with the caller's credentials for the event watcher, when the connection has one. */
  eventsUrl(id: string, caller: Caller): string | undefined {
    const connection = configFor(this.entry(id).config, caller);
    if (!connection.amqpUrl) {
      return undefined;
    }
    return amqpUrlWithCredentials(connection.amqpUrl, connection.username, connection.password);
  }

  /** AMQP URL with the caller's credentials for `vhost` – stream reader and live tail. */
  amqpUrl(id: string, vhost: string, caller: Caller): string | undefined {
    const url = this.eventsUrl(id, caller);
    return url === undefined ? undefined : amqpUrlForVhost(url, vhost);
  }

  /** What the broker allows – per broker user, since tags and permissions differ. */
  async capabilities(id: string, caller: Caller, refresh = false): Promise<Capabilities> {
    const entry = this.entry(id);
    const key = brokerScope(caller);
    const cached = entry.capabilities.get(key);
    if (!refresh && cached && Date.now() - cached.at < CAPABILITIES_TTL_MS) {
      return cached.value;
    }
    const value = await detectCapabilities(this.client(id, caller));
    remember(entry.capabilities, key, { value, at: Date.now() });
    return value;
  }

  /**
   * Builds a config from UI input. Secrets missing in an edit (or a test of one) are taken from
   * the existing entry – only while its addresses stay the same, so a saved password never goes
   * to a host it was not given for.
   */
  resolveInput(input: ConnectionInput): ConnectionConfig {
    const saved = input.id ? this.entries.get(input.id)?.config : undefined;
    const auth = input.auth;
    const sameBroker =
      saved !== undefined &&
      sameEndpoint(saved.managementUrl, input.managementUrl) &&
      sameEndpoint(saved.amqpUrl, input.amqpUrl || undefined);
    if (saved && !sameBroker && leavesOutSecret(auth, saved)) {
      throw new AppError(
        'validation',
        `The broker address changed – enter the ${auth.type === 'bearer' ? 'token' : 'password'} again`,
      );
    }
    const existing = sameBroker ? saved : undefined;
    const candidate = {
      id: input.id ?? slugify(input.name),
      name: input.name,
      managementUrl: input.managementUrl,
      amqpUrl: input.amqpUrl || undefined,
      prometheusUrls: input.prometheusUrls?.length ? input.prometheusUrls : undefined,
      prometheusServer:
        input.prometheusServer &&
        prometheusServerConfig(input.prometheusServer, saved?.prometheusServer),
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
      throw new AppError(
        'validation',
        parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
      );
    }
    try {
      createClient({ ...parsed.data, id: candidate.id }); // validates the URL
    } catch (error) {
      throw new AppError('validation', (error as Error).message);
    }
    return { ...parsed.data, id: candidate.id };
  }

  /** A throwaway client for "test connection" before saving. */
  testClient(input: ConnectionInput): ManagementClient {
    const config = this.resolveInput(input);
    return createClient(
      config,
      { retries: 0, timeoutMs: 8_000 },
      this.observer(config.id, 'management', undefined),
    );
  }

  async add(input: ConnectionInput): Promise<ConnectionSummary> {
    this.assertEditable();
    const config = this.resolveInput({
      ...input,
      id: input.id ?? this.uniqueId(slugify(input.name)),
    });
    if (this.entries.has(config.id)) {
      throw new AppError('conflict', `Connection "${config.id}" already exists`);
    }
    this.entries.set(config.id, newEntry(config, 'user'));
    await this.save();
    return this.get(config.id);
  }

  async update(id: string, input: ConnectionInput): Promise<ConnectionSummary> {
    this.assertEditable();
    const entry = this.entry(id);
    if (entry.source !== 'user') {
      throw new AppError('read_only', `Connection "${id}" ${NOT_HERE[entry.source]} edited here`);
    }
    this.entries.set(id, newEntry(this.resolveInput({ ...input, id }), 'user'));
    await this.save();
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    this.assertEditable();
    const entry = this.entry(id);
    if (entry.source !== 'user') {
      throw new AppError('read_only', `Connection "${id}" ${NOT_HERE[entry.source]} removed here`);
    }
    this.entries.delete(id);
    await this.save();
  }

  /**
   * Adds connections from an export file. One whose id is taken, or that is not valid, is
   * skipped with the reason; the others are saved together.
   */
  async importConnections(inputs: readonly ConnectionInput[]): Promise<ImportConnectionsResult> {
    this.assertEditable();
    const result: ImportConnectionsResult = { added: [], skipped: [] };
    for (const input of inputs) {
      const id = input.id ?? slugify(input.name);
      if (this.entries.has(id)) {
        result.skipped.push({ name: input.name, reason: `a connection "${id}" exists already` });
        continue;
      }
      try {
        const config = this.resolveInput({ ...input, id });
        this.entries.set(id, newEntry(config, 'user'));
        result.added.push(config.name);
      } catch (error) {
        if (!(error instanceof AppError)) {
          throw error;
        }
        result.skipped.push({ name: input.name, reason: error.message });
      }
    }
    if (result.added.length > 0) {
      await this.save();
    }
    return result;
  }

  /**
   * Replaces the connections discovered in Kubernetes with `found`; an unchanged one keeps its
   * clients. Returns why some were left out – an id a configured connection already has.
   */
  replaceDiscovered(found: readonly ConnectionConfig[]): string[] {
    const notes: string[] = [];
    const ids = new Set<string>();
    for (const config of found) {
      const existing = this.entries.get(config.id);
      if (existing && existing.source !== 'kubernetes') {
        notes.push(`${config.name}: a connection "${config.id}" exists already`);
        continue;
      }
      ids.add(config.id);
      if (!existing || JSON.stringify(existing.config) !== JSON.stringify(config)) {
        this.entries.set(config.id, newEntry(config, 'kubernetes'));
      }
    }
    for (const [id, entry] of this.entries) {
      if (entry.source === 'kubernetes' && !ids.has(id)) {
        this.entries.delete(id);
      }
    }
    return notes;
  }

  private entry(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) {
      throw new AppError('not_found', `Unknown connection "${id}"`);
    }
    return entry;
  }

  private assertEditable() {
    if (!this.options.allowEdit) {
      throw new AppError('read_only', 'Editing connections is disabled on this server');
    }
  }

  private uniqueId(base: string): string {
    let id = base;
    for (let suffix = 2; this.entries.has(id); suffix++) {
      id = `${base}-${suffix}`;
    }
    return id;
  }

  private async save(): Promise<void> {
    await this.store?.save(
      [...this.entries.values()]
        .filter((entry) => entry.source === 'user')
        .map((entry) => entry.config),
    );
  }
}

/**
 * The Prometheus server settings from UI input. A secret left out of an edit is kept – but only
 * for the same server: a changed address must not receive the saved password or token.
 */
function prometheusServerConfig(
  input: PrometheusServerInput,
  saved: PrometheusServerConfig | undefined,
): Partial<PrometheusServerConfig> {
  const auth = input.auth;
  const kept = saved && sameEndpoint(saved.url, input.url) ? saved : undefined;
  if (saved && !kept && leavesOutSecret(auth, saved)) {
    throw new AppError(
      'validation',
      'prometheusServer: the server address changed – enter its password or token again',
    );
  }
  return stripUndefined({
    url: input.url,
    selector: input.selector ?? '',
    username: auth.type === 'basic' ? auth.username : undefined,
    password: auth.type === 'basic' ? (auth.password ?? kept?.password) : undefined,
    token: auth.type === 'bearer' ? (auth.token ?? kept?.token) : undefined,
  });
}

/** Whether an edit leaves out a secret of its kind that the saved settings have. */
function leavesOutSecret(
  auth: PrometheusServerInput['auth'],
  saved: { password?: string | undefined; token?: string | undefined },
): boolean {
  return (
    (auth.type === 'basic' && auth.password === undefined && saved.password !== undefined) ||
    (auth.type === 'bearer' && auth.token === undefined && saved.token !== undefined)
  );
}

/**
 * Whether `next` reaches the same scheme, host and port as `saved` – also for `amqp:` URLs, which
 * have no origin. No URL now means nowhere to send a secret; a new one is a new place.
 */
function sameEndpoint(saved: string | undefined, next: string | undefined): boolean {
  if (next === undefined) {
    return true;
  }
  if (saved === undefined) {
    return false;
  }
  try {
    const [savedUrl, nextUrl] = [new URL(saved), new URL(next)];
    return savedUrl.protocol === nextUrl.protocol && savedUrl.host === nextUrl.host;
  } catch {
    return false; // an invalid URL is refused by the schema afterwards
  }
}

function newEntry(config: ConnectionConfig, source: Entry['source']): Entry {
  return { config, source, clients: new Map(), capabilities: new Map() };
}

function toSummary(entry: Entry): ConnectionSummary {
  const config = entry.config;
  const auth: ConnectionSummary['auth'] = config.token
    ? { type: 'bearer' }
    : config.username
      ? { type: 'basic', username: config.username }
      : { type: 'none' };
  return stripUndefined({
    id: config.id,
    name: config.name,
    managementUrl: config.managementUrl,
    amqpUrl: config.amqpUrl && redactUrl(config.amqpUrl),
    prometheusUrls: config.prometheusUrls,
    prometheusServer: config.prometheusServer && {
      url: config.prometheusServer.url,
      selector: config.prometheusServer.selector,
      auth: prometheusServerAuth(config.prometheusServer),
    },
    environment: config.environment,
    color: config.color,
    readOnly: config.readOnly,
    source: entry.source,
    auth,
    tls: config.tls && {
      caFile: config.tls.caFile,
      certFile: config.tls.certFile,
      insecureSkipVerify: config.tls.insecureSkipVerify,
      hasClientCert: Boolean(config.tls.certFile && config.tls.keyFile),
    },
  }) as ConnectionSummary;
}

function stripUndefined<TObject extends object>(object: TObject): TObject {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined),
  ) as TObject;
}

/** How the Prometheus server is signed in to, without the secret. */
export function prometheusServerAuth(
  prometheusServer: PrometheusServerConfig,
): NonNullable<ConnectionSummary['prometheusServer']>['auth'] {
  if (prometheusServer.token) {
    return { type: 'bearer' };
  }
  return prometheusServer.username
    ? { type: 'basic', username: prometheusServer.username }
    : { type: 'none' };
}
