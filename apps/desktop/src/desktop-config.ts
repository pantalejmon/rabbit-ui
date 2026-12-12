import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from '@rabbit-ui/server/config';
import type { AppConfig } from '@rabbit-ui/server/config.dto';

/** Optional config file in the app's data directory (docs/desktop.md#configuration). */
export const CONFIG_FILE_NAME = 'rabbit-ui.config.yaml';
/** Only this machine may connect, and only the window knows the token. */
export const LOOPBACK_HOST = '127.0.0.1';
/** The operating system picks a free port. */
const ANY_FREE_PORT = 0;

export interface DesktopConfigOptions {
  /** The app's data directory: config file, saved connections. */
  dataDir: string;
  token: string;
  /** Who the audit log names. */
  user: string;
  /** The built UI shipped with an installed app; found by the server in a checkout. */
  uiDir?: string;
  env?: NodeJS.ProcessEnv;
}

/**
 * The server config of the desktop app: the optional config file and `RABBIT_UI_*` variables as
 * for the server, then what the app decides itself – loopback, a free port, the window's token,
 * connections saved in the data directory.
 */
export function desktopConfig(options: DesktopConfigOptions): AppConfig {
  const env = options.env ?? process.env;
  const file = join(options.dataDir, CONFIG_FILE_NAME);
  const base = loadConfig({
    configPath: env.RABBIT_UI_CONFIG ?? (existsSync(file) ? file : undefined),
    env,
    overrides: { host: LOOPBACK_HOST, port: ANY_FREE_PORT },
  });
  return {
    ...base,
    server: {
      ...base.server,
      dataDir: base.server.dataDir ?? options.dataDir,
      uiDir: options.uiDir ?? base.server.uiDir,
      trustProxy: false,
    },
    auth: { mode: 'desktop', token: options.token, user: options.user },
  };
}
