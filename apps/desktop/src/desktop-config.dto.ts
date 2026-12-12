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
