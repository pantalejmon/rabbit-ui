import { BrowserWindow, shell, type Session } from 'electron';
import { APP_ORIGIN, externalUrl, isAppUrl } from './navigation.js';
import { MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH } from './window-state.js';
import type { WindowStateStore } from './window-state-store.js';

const APP_TITLE = 'rabbit-ui';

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
  const state = states.load();
  const window = new BrowserWindow({
    ...state,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    title: APP_TITLE,
    show: false,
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

  void window.loadURL(`${APP_ORIGIN}/`);
  return window;
}
