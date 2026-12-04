import electronUpdater from 'electron-updater';

/** Set to `false` (or `0`, `no`, `off`) to never look for updates (docs/desktop.md#updates). */
export const AUTO_UPDATE_ENV = 'RABBIT_UI_AUTO_UPDATE';
const DISABLED_VALUES = new Set(['false', '0', 'no', 'off']);

export interface UpdateEnvironment {
  /** Installed from an installer, not started from a checkout. */
  isPackaged: boolean;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
}

/**
 * Why this copy of the app does not update itself, or `undefined` when it does. On Linux only
 * the AppImage replaces itself; a .deb belongs to the system's package manager, and replacing
 * it would need root. On Windows the installed app updates, the portable one does not.
 */
export function updatesDisabledBecause(where: UpdateEnvironment): string | undefined {
  if (!where.isPackaged) {
    return 'started from a checkout';
  }
  const setting = where.env[AUTO_UPDATE_ENV]?.trim().toLowerCase();
  if (setting !== undefined && DISABLED_VALUES.has(setting)) {
    return `${AUTO_UPDATE_ENV}=${setting}`;
  }
  if (where.platform === 'linux' && !where.env.APPIMAGE) {
    return 'installed as a system package, not as an AppImage – install the newer package instead';
  }
  // set by the launcher of the portable Windows build; the updater would install over it
  if (where.platform === 'win32' && where.env.PORTABLE_EXECUTABLE_DIR) {
    return 'the portable build – download the newer one instead';
  }
  return undefined;
}

/**
 * Looks for a newer release on GitHub once per start, downloads it in the background and
 * installs it when the app quits; the system shows a notification when it is ready. Failures –
 * offline, an unsigned macOS build – are logged, never shown: the app works without updates.
 */
export function checkForUpdates(where: UpdateEnvironment): void {
  const disabled = updatesDisabledBecause(where);
  if (disabled) {
    console.info(`Automatic updates are off: ${disabled}`);
    return;
  }
  const { autoUpdater } = electronUpdater;
  // reports each step and every failure on the app's output
  autoUpdater.logger = console;
  autoUpdater.checkForUpdatesAndNotify().catch(() => {
    // logged by autoUpdater.logger already; the app works without updates
  });
}
