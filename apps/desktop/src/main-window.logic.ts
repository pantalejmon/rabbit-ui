import { join } from 'node:path';
import { app, BrowserWindow, nativeImage, shell, type Session } from 'electron';
import { APP_ORIGIN, externalUrl, isAppUrl } from './navigation.logic.js';
import { windowShortcut } from './shortcuts.logic.js';
import { TITLE_BAR_HEIGHT_PX, titleBarOverlay } from './title-bar.logic.js';
import { uiDrawsWindowControls } from './window-controls.logic.js';
import { MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH } from './window-state.logic.js';
import type { WindowStateStore } from './window-state.store.js';
import type { WindowAction } from './shortcuts.dto.js';

const APP_TITLE = 'rabbit-ui';
/** Size of the macOS window buttons, to centre them in the top bar. */
const MAC_BUTTON_SIZE_PX = 14;
/** Distance of the macOS window buttons from the window's left edge. */
const MAC_BUTTON_INSET_PX = 16;
/** Width of the window icon on Linux; the compositor scales it to what it shows (96 on KDE). */
const LINUX_ICON_PX = 256;
/** Zoom steps of the shortcuts, as Chromium's own (level 0 is 100 %). */
const ZOOM_STEP = 0.5;

/** Links that leave the app open in the system browser; anything else is just refused. */
function openOutside(url: string): void {
  const target = externalUrl(url);
  if (target) {
    void shell.openExternal(target);
  }
}

/**
 * The app's window: the same UI as in a browser, with no access to Node or Electron, unable
 * to navigate away from the app or open other windows (docs/desktop.md#security).
 */
export function createMainWindow(session: Session, states: WindowStateStore): BrowserWindow {
  const mac = process.platform === 'darwin';
  const state = states.load();
  const window = new BrowserWindow({
    ...state,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    title: APP_TITLE,
    show: false,
    // the UI's top bar is the title bar (docs/desktop.md#window)
    titleBarStyle: 'hidden',
    ...titleBarOptions(),
    ...linuxIcon(),
    webPreferences: {
      session,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      navigateOnDragDrop: false,
      spellcheck: false,
    },
  });
  if (state.maximized) {
    window.maximize();
  }
  window.once('ready-to-show', () => window.show());
  states.track(window);

  const contents = window.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  const stayInApp = (event: Electron.Event, url: string) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      openOutside(url);
    }
  };
  contents.on('will-navigate', stayInApp);
  contents.on('will-redirect', stayInApp);
  contents.on('will-attach-webview', (event) => event.preventDefault());

  // The UI sets its theme-color to its top bar's colour; Electron's buttons follow the theme.
  if (process.platform === 'win32') {
    contents.on('did-change-theme-color', (_event, colour) => {
      window.setTitleBarOverlay(titleBarOverlay(colour));
    });
  }
  if (!mac) {
    contents.on('before-input-event', (event, input) => {
      const action = windowShortcut(input);
      if (action) {
        event.preventDefault();
        perform(window, action);
      }
    });
  }

  void window.loadURL(`${APP_ORIGIN}/`);
  return window;
}

/**
 * On Linux the taskbar shows the icon of the .desktop file matching the window – there is none
 * for an AppImage or a checkout, so Wayland showed a generic one. The window's own icon is used
 * instead (X11, and Wayland's xdg-toplevel-icon, e.g. KDE). Windows and macOS take it from the
 * executable and the bundle.
 */
function linuxIcon(): Electron.BrowserWindowConstructorOptions {
  if (process.platform !== 'linux') {
    return {};
  }
  // electron-builder.yml ships build/icon.png inside the app
  const icon = nativeImage.createFromPath(join(app.getAppPath(), 'build', 'icon.png'));
  return icon.isEmpty() ? {} : { icon: icon.resize({ width: LINUX_ICON_PX }) };
}

/**
 * Who draws the window buttons over the top bar: macOS its lights, Electron on Windows, the UI
 * itself on Linux (window-controls.ts).
 */
function titleBarOptions(): Electron.BrowserWindowConstructorOptions {
  if (process.platform === 'darwin') {
    return {
      // true: the UI learns where the lights are through the titlebar-area-* CSS variables
      titleBarOverlay: true,
      trafficLightPosition: {
        x: MAC_BUTTON_INSET_PX,
        y: Math.round((TITLE_BAR_HEIGHT_PX - MAC_BUTTON_SIZE_PX) / 2),
      },
    };
  }
  return uiDrawsWindowControls(process.platform) ? {} : { titleBarOverlay: titleBarOverlay(null) };
}

/** A window shortcut outside macOS, where the window has no menu to give them. */
function perform(window: BrowserWindow, action: WindowAction): void {
  const contents = window.webContents;
  switch (action) {
    case 'reload':
      contents.reload();
      return;
    case 'zoom-in':
      contents.setZoomLevel(contents.getZoomLevel() + ZOOM_STEP);
      return;
    case 'zoom-out':
      contents.setZoomLevel(contents.getZoomLevel() - ZOOM_STEP);
      return;
    case 'zoom-reset':
      contents.setZoomLevel(0);
      return;
    case 'toggle-full-screen':
      window.setFullScreen(!window.isFullScreen());
      return;
    case 'toggle-dev-tools':
      contents.toggleDevTools();
      return;
  }
}
