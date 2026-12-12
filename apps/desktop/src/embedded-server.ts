import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { userInfo } from 'node:os';
import { buildApp } from '@rabbit-ui/server/app';
import { desktopConfig, LOOPBACK_HOST } from './desktop-config.js';
import { keychainVault } from './keychain-vault.js';

const TOKEN_BYTES = 32;
const UNKNOWN_USER = 'desktop';

export interface EmbeddedServer {
  /** `http://127.0.0.1:<port>` */
  origin: string;
  /** Sent by the window on every request; never given to the page itself. */
  token: string;
  close: () => Promise<void>;
}

function osUser(): string {
  try {
    return userInfo().username || UNKNOWN_USER;
  } catch {
    return UNKNOWN_USER; // no passwd entry (some containers): the audit log says "desktop"
  }
}

/**
 * Starts the rabbit-ui server inside this process, reachable by the app's window only. `uiDir`:
 * the UI shipped with an installed app.
 */
export async function startEmbeddedServer(
  dataDir: string,
  uiDir: string | undefined,
  log: { file: string; reveal: () => void },
): Promise<EmbeddedServer> {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  const config = desktopConfig({ dataDir, token, user: osUser(), uiDir });
  const server = await buildApp({
    config,
    connectionVault: await keychainVault(),
    logFile: log.file,
    revealLogFile: log.reveal,
  });
  await server.listen({ host: LOOPBACK_HOST, port: config.server.port });
  const { port } = server.server.address() as AddressInfo;
  return {
    origin: `http://${LOOPBACK_HOST}:${port}`,
    token,
    close: () => server.close(),
  };
}
