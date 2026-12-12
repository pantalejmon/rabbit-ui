import type { RequestLog } from '../../platform/request-log.js';
import type { SecretVault } from './connection-store.dto.js';

export interface RegistryOptions {
  /** Where connections added in the UI are saved; in memory only when unset. */
  dataDir?: string | undefined;
  allowEdit: boolean;
  /** Encrypts the saved connections (the desktop app's keychain). */
  vault?: SecretVault | undefined;
  /** Where every broker call is recorded for the Requests panel. */
  requestLog?: RequestLog | undefined;
}
