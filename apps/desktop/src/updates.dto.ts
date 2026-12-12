export interface UpdateEnvironment {
  /** Installed from an installer, not started from a checkout. */
  isPackaged: boolean;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
}
