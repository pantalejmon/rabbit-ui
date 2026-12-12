import { closeSync, openSync, writeSync } from 'node:fs';
import type { AppMeta } from '@rabbit-ui/core/connections/contract';
import type { ApiProblem } from '@rabbit-ui/core/platform/api-problem';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerAuditRoutes } from './modules/audit/audit.routes.js';
import { BrokerPasswordCheck } from './modules/connections/broker-password-check.js';
import { ConnectionRegistry } from './modules/connections/connection-registry.js';
import type { SecretVault } from './modules/connections/connection-store.js';
import { registerConnectionRoutes } from './modules/connections/connections.routes.js';
import { KubernetesDiscovery } from './modules/connections/kubernetes-discovery.js';
import { DefinitionsService } from './modules/definitions/definitions.service.js';
import { registerDefinitionsRoutes } from './modules/definitions/definitions.routes.js';
import { AmqpMessageService } from './modules/messages/amqp-message.service.js';
import { MessageService } from './modules/messages/message.service.js';
import { registerMessageRoutes } from './modules/messages/messages.routes.js';
import { registerTailRoutes } from './modules/messages/tail.routes.js';
import { registerOverviewRoutes } from './modules/overview/overview.routes.js';
import { PolicyService } from './modules/policies/policy.service.js';
import { registerPolicyRoutes } from './modules/policies/policies.routes.js';
import { FederationService } from './modules/federation/federation.service.js';
import { registerFederationRoutes } from './modules/federation/federation.routes.js';
import { ShovelService } from './modules/shovels/shovel.service.js';
import { registerShovelRoutes } from './modules/shovels/shovels.routes.js';
import { ObjectEditService } from './modules/topology/object-edit.service.js';
import { registerObjectEditRoutes } from './modules/topology/object-edit.routes.js';
import { RecreateJobs } from './modules/topology/recreate-jobs.js';
import { RecreateRunner } from './modules/topology/recreate-runner.js';
import { registerRecreateRoutes } from './modules/topology/recreate.routes.js';
import { RecreateService } from './modules/topology/recreate.service.js';
import { TopologyHub, type HubOptions } from './modules/topology/topology-hub.js';
import { registerTopologyRoutes } from './modules/topology/topology.routes.js';
import { AuditLog } from './platform/audit-log.js';
import { registerAuth } from './platform/auth/auth.js';
import type { AppConfig } from './platform/config/config.js';
import { ConfigError } from './platform/config/config-error.js';
import { sendError } from './platform/http/problem.js';
import { registerEventStreams } from './platform/http/sse.js';
import { KubeApi } from './platform/kubernetes/kube-api.js';
import { serveUi } from './platform/static-ui.js';
import { VERSION } from './platform/version.js';
import { RequestLog } from './platform/request-log.js';
import { registerRequestLog } from './platform/request-log.routes.js';
import { WriteGuard } from './platform/write-guard.js';

const MAX_PARAM_LENGTH = 1000; // broker object names can be long
const BODY_LIMIT_BYTES = 5 * 1024 * 1024; // definitions imports
const LOG_FILE_MODE = 0o600;

export interface BuildAppOptions {
  config: AppConfig;
  /** Override the logger (tests pass `false`). */
  logger?: boolean | object;
  hub?: Partial<HubOptions>;
  /** Encrypts saved connections – the desktop app passes the OS keychain (docs/desktop.md). */
  connectionVault?: SecretVault;
  /** Writes the log to this file instead of stdout – the desktop app has no console. */
  logFile?: string;
  /** Shows the log file in the system's file manager (desktop app). */
  revealLogFile?: () => void;
}

/** Wires platform and modules together. Everything else lives in the modules. */
export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config } = options;
  const logStream = options.logFile === undefined ? undefined : syncFileStream(options.logFile);
  const app = Fastify({
    logger: options.logger ?? {
      level: config.server.logLevel,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
      ...(logStream && { stream: logStream }),
    },
    routerOptions: { maxParamLength: MAX_PARAM_LENGTH },
    bodyLimit: BODY_LIMIT_BYTES,
    trustProxy: config.server.trustProxy,
  });
  if (logStream) {
    app.addHook('onClose', async () => logStream.close());
  }
  app.setErrorHandler((error, request, reply) => sendError(reply, error, request.log));
  registerEventStreams(app);

  const requestLog = new RequestLog();
  const registry = new ConnectionRegistry(config.connections, {
    requestLog,
    // Connections saved in the UI hold passwords; with broker sign-in nobody may borrow them.
    dataDir: config.auth.mode === 'rabbitmq' ? undefined : config.server.dataDir,
    allowEdit: config.server.allowConnectionEdit,
    vault: options.connectionVault,
  });
  await registry.loadSaved();
  if (registry.unreadableFile) {
    app.log.error(
      { movedTo: registry.unreadableFile },
      'saved connections could not be read (encrypted with another keychain, or damaged); ' +
        'moved aside, starting without them',
    );
  }
  const discovery = await startDiscovery(config, registry, app);
  const audit = new AuditLog({ log: app.log, file: config.server.auditFile });
  const guard = new WriteGuard({
    serverReadOnly: config.server.readOnly,
    isConnectionReadOnly: (id) => registry.isReadOnly(id),
    access: config.access,
    audit,
  });
  const hub = new TopologyHub(registry, app.log, options.hub);
  app.addHook('onClose', async () => hub.close());

  const brokerPasswords =
    config.auth.mode === 'rabbitmq'
      ? new BrokerPasswordCheck(registry, config.auth.connection)
      : undefined;
  // First: its hook guards every route registered below.
  registerAuth(app, config.auth, { access: config.access, brokerPasswords });
  registerRequestLog(app, requestLog, guard);

  // Probes run every few seconds; logging each one would bury everything else.
  app.get('/healthz', { logLevel: 'warn' }, async () => ({ status: 'ok' }));
  app.get('/readyz', { logLevel: 'warn' }, async () => ({
    status: 'ok',
    connections: registry.list().length,
  }));
  app.get('/api/meta', { config: { public: true } }, async (): Promise<AppMeta> => ({
    name: 'rabbit-ui',
    version: VERSION,
    readOnly: config.server.readOnly,
    allowConnectionEdit: config.server.allowConnectionEdit,
    persistentConnections: registry.persistent,
    ...(registry.secretStorage && { secretStorage: registry.secretStorage }),
    ...(registry.unreadableFile && { unreadableConnectionsFile: registry.unreadableFile }),
    ...(options.logFile && { logFile: options.logFile }),
    ...(options.revealLogFile && { canRevealLogFile: true }),
  }));
  const reveal = options.revealLogFile;
  if (reveal) {
    // opens nothing the caller names: the one file the app was started with
    app.post('/api/log-file/reveal', async (_req, reply) => {
      reveal();
      return reply.code(204).send();
    });
  }

  registerConnectionRoutes(app, registry, guard, discovery);
  registerOverviewRoutes(app, registry);
  registerTopologyRoutes(app, registry, hub);
  const objects = new ObjectEditService(registry, guard);
  registerObjectEditRoutes(app, objects);
  registerRecreateRoutes(
    app,
    new RecreateService(
      registry,
      guard,
      new RecreateRunner(registry, guard, objects),
      new RecreateJobs(),
    ),
  );
  registerShovelRoutes(app, new ShovelService(registry, guard));
  registerFederationRoutes(app, new FederationService(registry, guard));
  registerPolicyRoutes(app, new PolicyService(registry, guard));
  registerDefinitionsRoutes(app, new DefinitionsService(registry, guard));
  const amqpMessages = new AmqpMessageService(registry, guard);
  app.addHook('onClose', async () => amqpMessages.close());
  registerMessageRoutes(app, new MessageService(registry, guard), amqpMessages);
  registerTailRoutes(app, registry, guard, amqpMessages);
  registerAuditRoutes(app, audit, guard);

  app.all('/api/*', async (_req, reply) => {
    reply
      .code(404)
      .send({ error: 'not_found', message: 'Unknown API endpoint' } satisfies ApiProblem);
  });

  if (!(await serveUi(app, config.server.uiDir))) {
    app.log.warn(
      'UI build not found – serving API only (run `pnpm build` or use the Vite dev server)',
    );
  }
  return app;
}

/** docs/kubernetes.md#discovery – the first look happens before the server listens. */
async function startDiscovery(
  config: AppConfig,
  registry: ConnectionRegistry,
  app: FastifyInstance,
): Promise<KubernetesDiscovery | undefined> {
  const discoveryConfig = config.kubernetes.discovery;
  if (!discoveryConfig.enabled) {
    return undefined;
  }
  let api: KubeApi;
  try {
    api = new KubeApi({
      url: discoveryConfig.apiUrl,
      tokenFile: discoveryConfig.tokenFile,
      caFile: discoveryConfig.caFile,
    });
  } catch (error) {
    throw new ConfigError(`kubernetes.discovery: ${(error as Error).message}`, { cause: error });
  }
  const discovery = new KubernetesDiscovery(
    api,
    registry,
    {
      namespaces: discoveryConfig.namespaces,
      defaults: { environment: discoveryConfig.environment, readOnly: discoveryConfig.readOnly },
      // with broker sign-in every call uses the user's own credentials
      credentials: config.auth.mode !== 'rabbitmq',
      intervalMs: discoveryConfig.intervalSeconds * 1000,
    },
    app.log,
  );
  await discovery.refresh();
  discovery.start();
  app.addHook('onClose', async () => discovery.stop());
  return discovery;
}

/**
 * Log lines written straight to the file as they come, so a crash keeps the lines before it –
 * the reason to read the log at all. The desktop app logs little; synchronous writes cost nothing.
 */
function syncFileStream(file: string): { write: (line: string) => void; close: () => void } {
  const fd = openSync(file, 'a', LOG_FILE_MODE);
  return { write: (line) => void writeSync(fd, line), close: () => closeSync(fd) };
}
