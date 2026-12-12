import { OPEN_ACCESS } from '@rabbit-ui/core/platform/access.logic';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import type { z } from 'zod';
import { parsePasswordHash } from '../auth/password-hash.util.js';
import type { AuthConfig, RabbitmqAuthConfig } from './auth-config.dto.js';
import type { authConfigSchema } from './auth-config.schema.js';
import { ConfigError } from './config.error.js';
import type { AppConfig, ConnectionConfig, LoadConfigOptions } from './config.dto.js';
import { configSchema } from './config.schema.js';
import { isLoopback } from './loopback.util.js';

/**
 * Replaces `${VAR}` and `${VAR:-default}` in every string of the YAML tree so
 * secrets can come from the environment (Kubernetes secrets, .env files).
 */
export function interpolateEnv(value: unknown, env: NodeJS.ProcessEnv): unknown {
  if (typeof value === 'string') {
    return value.replace(
      /\$\{([A-Z0-9_]+)(?::-([^}]*))?\}/gi,
      (_m, name: string, fallback?: string) => {
        const value = env[name];
        if (value !== undefined) {
          return value;
        }
        if (fallback !== undefined) {
          return fallback;
        }
        throw new ConfigError(`Environment variable ${name} referenced in config is not set`);
      },
    );
  }
  if (Array.isArray(value)) {
    return value.map((value) => interpolateEnv(value, env));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, interpolateEnv(item, env)]),
    );
  }
  return value;
}

export function slugify(name: string): string {
  return (
    name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'connection'
  );
}

function bool(value: string | undefined): boolean | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  return /^(1|true|yes|on)$/i.test(value);
}

/**
 * Loads config from (in increasing precedence): defaults → YAML file →
 * RABBIT_UI_* env vars → CLI overrides.
 */
export function loadConfig(options: LoadConfigOptions = {}): AppConfig {
  const env = options.env ?? process.env;
  const configPath = options.configPath ?? env.RABBIT_UI_CONFIG;
  let raw: Record<string, unknown> = {};
  let baseDir = process.cwd();

  if (configPath) {
    const abs = resolve(configPath);
    baseDir = dirname(abs);
    let text: string;
    try {
      text = readFileSync(abs, 'utf8');
    } catch (error) {
      throw new ConfigError(`Cannot read config file ${abs}: ${(error as Error).message}`);
    }
    raw = (interpolateEnv(parseYaml(text) ?? {}, env) as Record<string, unknown>) ?? {};
  }

  const server = { ...((raw.server as Record<string, unknown>) ?? {}) };
  const setIf = (key: string, value: unknown) => {
    if (value !== undefined) {
      server[key] = value;
    }
  };
  setIf('host', env.RABBIT_UI_HOST);
  setIf('port', env.RABBIT_UI_PORT ? Number(env.RABBIT_UI_PORT) : undefined);
  setIf('readOnly', bool(env.RABBIT_UI_READ_ONLY));
  setIf('allowConnectionEdit', bool(env.RABBIT_UI_ALLOW_CONNECTION_EDIT));
  setIf('dataDir', env.RABBIT_UI_DATA_DIR);
  setIf('uiDir', env.RABBIT_UI_STATIC_DIR);
  setIf('logLevel', env.RABBIT_UI_LOG_LEVEL);
  setIf('trustProxy', bool(env.RABBIT_UI_TRUST_PROXY));
  setIf('auditFile', env.RABBIT_UI_AUDIT_FILE);

  const rawKubernetes = (raw.kubernetes as Record<string, unknown> | undefined) ?? {};
  const discovery = { ...((rawKubernetes.discovery as Record<string, unknown>) ?? {}) };
  const discoveryEnabled = bool(env.RABBIT_UI_KUBERNETES_DISCOVERY);
  if (discoveryEnabled !== undefined) {
    discovery.enabled = discoveryEnabled;
  }
  if (env.RABBIT_UI_KUBERNETES_NAMESPACES) {
    discovery.namespaces = env.RABBIT_UI_KUBERNETES_NAMESPACES.split(',')
      .map((namespace) => namespace.trim())
      .filter(Boolean);
  }
  setIf('host', options.overrides?.host);
  setIf('port', options.overrides?.port);

  const connections = [...((raw.connections as unknown[]) ?? [])];
  // Quick start: a single connection from env vars, handy for `docker run -e …`.
  if (env.RABBIT_UI_MANAGEMENT_URL) {
    connections.push({
      id: 'default',
      name: env.RABBIT_UI_CONNECTION_NAME ?? 'RabbitMQ',
      managementUrl: env.RABBIT_UI_MANAGEMENT_URL,
      amqpUrl: env.RABBIT_UI_AMQP_URL,
      prometheusUrls: env.RABBIT_UI_PROMETHEUS_URLS?.split(',')
        .map((user) => user.trim())
        .filter(Boolean),
      username: env.RABBIT_UI_USERNAME,
      password: env.RABBIT_UI_PASSWORD,
      environment: env.RABBIT_UI_ENVIRONMENT ?? 'other',
      readOnly: bool(env.RABBIT_UI_CONNECTION_READ_ONLY) ?? false,
    });
  }

  const rawAuth = env.RABBIT_UI_AUTH_MODE
    ? { ...((raw.auth as Record<string, unknown>) ?? {}), mode: env.RABBIT_UI_AUTH_MODE }
    : raw.auth;
  const parsed = configSchema.safeParse({
    ...raw,
    server,
    auth: rawAuth,
    connections,
    kubernetes: { ...rawKubernetes, discovery },
  });
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new ConfigError(`Invalid configuration:\n${issues.join('\n')}`);
  }

  const seen = new Set<string>();
  const resolved: ConnectionConfig[] = parsed.data.connections.map((connection) => {
    const id = connection.id ?? slugify(connection.name);
    if (seen.has(id)) {
      throw new ConfigError(`Duplicate connection id "${id}"`);
    }
    seen.add(id);
    return {
      ...connection,
      id,
      password: connection.password ?? readSecret(connection.passwordFile, baseDir),
      token: connection.token ?? readSecret(connection.tokenFile, baseDir),
      prometheusServer: connection.prometheusServer && {
        ...connection.prometheusServer,
        password:
          connection.prometheusServer.password ??
          readSecret(connection.prometheusServer.passwordFile, baseDir),
        token:
          connection.prometheusServer.token ??
          readSecret(connection.prometheusServer.tokenFile, baseDir),
      },
      tls: connection.tls && {
        ...connection.tls,
        caFile: connection.tls.caFile && resolve(baseDir, connection.tls.caFile),
        certFile: connection.tls.certFile && resolve(baseDir, connection.tls.certFile),
        keyFile: connection.tls.keyFile && resolve(baseDir, connection.tls.keyFile),
      },
    };
  });

  const resolveFile = (file: string | undefined) => file && resolve(baseDir, file);
  const serverConfig = parsed.data.server;
  const auth = resolveAuth(
    parsed.data.auth,
    serverConfig.host,
    baseDir,
    resolved,
    parsed.data.kubernetes.discovery.enabled,
  );
  return {
    server: {
      ...serverConfig,
      dataDir: serverConfig.dataDir && resolve(baseDir, serverConfig.dataDir),
      uiDir: serverConfig.uiDir && resolve(baseDir, serverConfig.uiDir),
      auditFile: serverConfig.auditFile && resolve(baseDir, serverConfig.auditFile),
      // Connections added in the UI would bring stored credentials into a mode that has none.
      allowConnectionEdit: serverConfig.allowConnectionEdit && auth.mode !== 'rabbitmq',
    },
    auth,
    access: parsed.data.access ?? OPEN_ACCESS,
    connections: resolved,
    kubernetes: {
      discovery: {
        ...parsed.data.kubernetes.discovery,
        tokenFile: resolveFile(parsed.data.kubernetes.discovery.tokenFile),
        caFile: resolveFile(parsed.data.kubernetes.discovery.caFile),
      },
    },
  };
}

/**
 * `auth.mode: rabbitmq`: every broker call uses the signed-in user's credentials, so connections
 * must not bring their own – they would be ignored, and an operator would think they apply.
 */
function brokerLoginAuth(
  auth: Extract<z.infer<typeof authConfigSchema>, { mode: 'rabbitmq' }>,
  connections: readonly ConnectionConfig[],
  discovery: boolean,
): RabbitmqAuthConfig {
  const withCredentials = connections.filter(
    (connection) =>
      connection.username !== undefined ||
      connection.password !== undefined ||
      connection.token !== undefined ||
      (connection.amqpUrl !== undefined && /:\/\/[^/]*@/.test(connection.amqpUrl)),
  );
  if (withCredentials.length > 0) {
    throw new ConfigError(
      `auth.mode rabbitmq signs in with each user's RabbitMQ credentials; remove the credentials ` +
        `of connection(s) ${withCredentials.map((withCredential) => `"${withCredential.id}"`).join(', ')}`,
    );
  }
  const connection = auth.connection ?? connections[0]?.id;
  // a discovered connection (docs/kubernetes.md#discovery) only exists once the server runs
  const mayBeDiscovered = discovery && auth.connection !== undefined;
  if (
    connection === undefined ||
    (!mayBeDiscovered &&
      !connections.some((connectionConfig) => connectionConfig.id === connection))
  ) {
    throw new ConfigError(
      connection === undefined
        ? 'auth.mode rabbitmq needs at least one connection to check passwords against' +
            (discovery ? ' – name a discovered one in auth.connection, k8s-<namespace>-<name>' : '')
        : `auth.connection: no connection "${connection}"`,
    );
  }
  return { ...auth, connection };
}

function resolveAuth(
  auth: z.infer<typeof authConfigSchema>,
  host: string,
  baseDir: string,
  connections: readonly ConnectionConfig[],
  discovery: boolean,
): AuthConfig {
  if (auth.mode === 'none') {
    if (!auth.allowRemote && !isLoopback(host)) {
      throw new ConfigError(
        `Refusing to listen on ${host} without authentication: anyone who can reach the port ` +
          'could use the configured broker credentials. Configure auth (docs/configuration.md), ' +
          'or set auth.allowRemote: true when a proxy in front of rabbit-ui authenticates users.',
      );
    }
    return auth;
  }
  if (auth.mode === 'oidc') {
    const { clientSecretFile, ...oidc } = auth;
    return {
      ...oidc,
      clientSecret: oidc.clientSecret ?? readSecret(clientSecretFile, baseDir),
      publicUrl: oidc.publicUrl.replace(/\/+$/, ''),
    };
  }
  if (auth.mode === 'rabbitmq') {
    return brokerLoginAuth(auth, connections, discovery);
  }
  const names = auth.users.map((user) => user.username);
  const duplicate = names.find((name, index) => names.indexOf(name) !== index);
  if (duplicate !== undefined) {
    throw new ConfigError(`auth.users: "${duplicate}" is listed twice`);
  }
  const users = auth.users.map((user) => {
    const passwordHash = user.passwordHash ?? readSecret(user.passwordHashFile, baseDir) ?? '';
    if (!parsePasswordHash(passwordHash)) {
      throw new ConfigError(
        `auth.users: the password hash of "${user.username}" is not one \`rabbit-ui hash-password\` produces`,
      );
    }
    return { username: user.username, passwordHash, groups: user.groups };
  });
  return { ...auth, users };
}

function readSecret(file: string | undefined, baseDir: string): string | undefined {
  if (!file) {
    return undefined;
  }
  try {
    return readFileSync(resolve(baseDir, file), 'utf8').trim();
  } catch (error) {
    throw new ConfigError(`Cannot read secret file ${file}: ${(error as Error).message}`);
  }
}
