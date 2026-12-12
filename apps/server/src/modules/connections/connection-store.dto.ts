import type { ConnectionConfig } from '../../platform/config/config.dto.js';

/**
 * Encrypts saved connections – the desktop app passes the operating system's keychain
 * (docs/desktop.md#saved-connections). Without one the file is plain JSON, mode 0600.
 */
export interface SecretVault {
  /** Recorded in the file, so a file sealed by something else is recognised. */
  readonly name: string;
  seal(text: string): Promise<string>;
  /**
   * Rejects when `sealed` cannot be decrypted (another keychain, another machine). `stale`: the
   * keychain has a newer key – the text should be sealed again.
   */
  open(sealed: string): Promise<{ text: string; stale: boolean }>;
}

export interface StoredConnections {
  connections: ConnectionConfig[];
  /** The file could not be read and was moved aside under this name, in the same directory. */
  unreadableFile?: string;
}
