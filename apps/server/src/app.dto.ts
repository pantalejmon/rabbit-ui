import type { SecretVault } from './modules/connections/connection-store.dto.js';
import type { HubOptions } from './modules/topology/topology-hub.dto.js';
import type { AppConfig } from './platform/config/config.dto.js';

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
