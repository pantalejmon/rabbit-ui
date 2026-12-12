import { safeStorage } from 'electron';
import type { SecretVault } from '@rabbit-ui/server/connection-store.dto';

/** Linux without a keyring: Chromium falls back to a key built into it – no protection. */
const NO_KEYRING_BACKEND = 'basic_text';

/**
 * Saved connections encrypted with the operating system's keychain (macOS Keychain, Windows
 * DPAPI, GNOME Keyring or KWallet). `undefined` when there is none: the file then stays plain
 * JSON, mode 0600, and the Connections page says so (docs/desktop.md#saved-connections).
 * Call it once the app is ready.
 */
export async function keychainVault(): Promise<SecretVault | undefined> {
  if (
    process.platform === 'linux' &&
    safeStorage.getSelectedStorageBackend() === NO_KEYRING_BACKEND
  ) {
    return undefined;
  }
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    return undefined;
  }
  return {
    name: 'electron-safe-storage',
    seal: async (text) => (await safeStorage.encryptStringAsync(text)).toString('base64'),
    open: async (sealed) => {
      const opened = await safeStorage.decryptStringAsync(Buffer.from(sealed, 'base64'));
      return { text: opened.result, stale: opened.shouldReEncrypt };
    },
  };
}
