import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { userInfo } from 'node:os';
import { buildApp } from '@rabbit-ui/server/app';
import { desktopConfig, LOOPBACK_HOST } from './desktop-config.logic.js';
import { KeychainVault } from './keychain.vault.js';

/** The server `buildApp` returns – typed through it, so the app needs no direct dependency on fastify. */
type AppServer = Awaited<ReturnType<typeof buildApp>>;

const TOKEN_BYTES = 32;
const UNKNOWN_USER = 'desktop';

function osUser(): string {
  try {
    return userInfo().username || UNKNOWN_USER;
  } catch {
    return UNKNOWN_USER; // no passwd entry (some containers): the audit log says "desktop"
  }
}

/** The rabbit-ui server running inside this process, reachable by the app's window only. */
export class EmbeddedServer {
  private constructor(
    private readonly server: AppServer,
    /** `http://127.0.0.1:<port>` */
    readonly origin: string,
    /** Sent by the window on every request; never given to the page itself. */
    readonly token: string,
  ) {}

  /** `uiDir`: the UI shipped with an installed app. */
  static async start(
    dataDir: string,
    uiDir: string | undefined,
    log: { file: string; reveal: () => void },
  ): Promise<EmbeddedServer> {
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    const config = desktopConfig({ dataDir, token, user: osUser(), uiDir });
    const server = await buildApp({
      config,
      connectionVault: await KeychainVault.available(),
      logFile: log.file,
      revealLogFile: log.reveal,
    });
    await server.listen({ host: LOOPBACK_HOST, port: config.server.port });
    const { port } = server.server.address() as AddressInfo;
    return new EmbeddedServer(server, `http://${LOOPBACK_HOST}:${port}`, token);
  }

  /** Ends open event streams and broker connections. */
  close(): Promise<void> {
    return this.server.close();
  }
}
