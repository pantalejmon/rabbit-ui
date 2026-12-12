import { join } from 'node:path';
import { app, BrowserWindow, dialog, Menu, session, shell } from 'electron';
import { VERSION } from '@rabbit-ui/server/version';
import { registerAppScheme, serveAppScheme } from './app-protocol.logic.js';
import { EmbeddedServer } from './embedded.server.js';
import { createMainWindow } from './main-window.logic.js';
import { prepareLogFile } from './log-file.logic.js';
import { buildMacMenu } from './menu.logic.js';
import { checkForUpdates } from './updates.logic.js';
import { WindowStateStore } from './window-state.store.js';

/** Cookies, storage and cache of the window – kept between runs, apart from Electron's default. */
const APP_PARTITION = 'persist:rabbit-ui';
/** Quitting does not wait longer than this for broker connections to close. */
const QUIT_TIMEOUT_MS = 3000;
/** What the window may ask the browser for: copy buttons write to the clipboard, nothing else. */
const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write']);

registerAppScheme();

function lockDown(appSession: Electron.Session): void {
  appSession.setPermissionRequestHandler((_contents, permission, callback) =>
    callback(ALLOWED_PERMISSIONS.has(permission)),
  );
  appSession.setPermissionCheckHandler((_contents, permission) =>
    ALLOWED_PERMISSIONS.has(permission),
  );
}

/**
 * Closes the server before the process ends, so broker connections close cleanly – but a
 * broker that does not answer must not keep the app from quitting.
 */
function closeOnQuit(server: EmbeddedServer): void {
  let closing = false;
  app.on('will-quit', (event) => {
    event.preventDefault();
    if (closing) {
      return;
    }
    closing = true;
    const deadline = new Promise<void>((resolve) => setTimeout(resolve, QUIT_TIMEOUT_MS));
    void Promise.race([server.close(), deadline])
      .catch((error: unknown) => console.error('Closing the server failed', error))
      // exit, not quit: a second quit while one is under way is ignored, and the windows are
      // closed already
      .finally(() => app.exit(0));
  });
}

async function start(): Promise<void> {
  await app.whenReady();
  const dataDir = app.getPath('userData');
  // installers put the UI next to the app archive (electron-builder.yml, extraResources)
  const uiDir = app.isPackaged ? join(process.resourcesPath, 'ui') : undefined;
  const logFile = prepareLogFile(dataDir);
  const revealLog = () => shell.showItemInFolder(logFile);
  const server = await EmbeddedServer.start(dataDir, uiDir, { file: logFile, reveal: revealLog });
  closeOnQuit(server);

  const appSession = session.fromPartition(APP_PARTITION);
  lockDown(appSession);
  const states = new WindowStateStore(dataDir);
  let window: BrowserWindow;
  // macOS keeps the app running after its window closed: no window to act on then
  serveAppScheme(appSession, server, () => (window.isDestroyed() ? undefined : window));
  Menu.setApplicationMenu(process.platform === 'darwin' ? buildMacMenu(VERSION, revealLog) : null);
  window = createMainWindow(appSession, states);
  app.on('second-instance', () => {
    if (window.isMinimized()) {
      window.restore();
    }
    window.focus();
  });
  app.on('activate', () => {
    // macOS: the app stays running without windows; the dock icon opens one again
    if (BrowserWindow.getAllWindows().length === 0) {
      window = createMainWindow(appSession, states);
    }
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
  checkForUpdates({ isPackaged: app.isPackaged, platform: process.platform, env: process.env });
}

// One instance: a second one would start its own server over the same saved connections.
if (app.requestSingleInstanceLock()) {
  start().catch((error: unknown) => {
    // an invalid config file is the usual cause; its message says what to fix
    dialog.showErrorBox(
      'rabbit-ui cannot start',
      error instanceof Error ? error.message : String(error),
    );
    app.exit(1);
  });
} else {
  app.quit();
}
