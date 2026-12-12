import { safeStorage } from 'electron';
import type { SecretVault } from '@rabbit-ui/server/connection-store.dto';

/** Linux without a keyring: Chromium falls back to a key built into it – no protection. */
const NO_KEYRING_BACKEND = 'basic_text';

/**
 * Saved connections encrypted with the operating system's keychain (macOS Keychain, Windows
 * DPAPI, GNOME Keyring or KWallet), see docs/desktop.md#saved-connections.
 */
export class KeychainVault implements SecretVault {
  readonly name = 'electron-safe-storage';

  private constructor() {}

  /**
   * The vault, or `undefined` when there is no keychain: the file then stays plain JSON, mode
   * 0600, and the Connections page says so. Call it once the app is ready.
   */
  static async available(): Promise<KeychainVault | undefined> {
    if (
      process.platform === 'linux' &&
      safeStorage.getSelectedStorageBackend() === NO_KEYRING_BACKEND
    ) {
      return undefined;
    }
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      return undefined;
    }
    return new KeychainVault();
  }

  async seal(text: string): Promise<string> {
    return (await safeStorage.encryptStringAsync(text)).toString('base64');
  }

  async open(sealed: string): Promise<{ text: string; stale: boolean }> {
    const opened = await safeStorage.decryptStringAsync(Buffer.from(sealed, 'base64'));
    return { text: opened.result, stale: opened.shouldReEncrypt };
  }
}
