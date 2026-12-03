import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { screen, type BrowserWindow } from 'electron';
import { restoreWindowState, type WindowState } from './window-state.js';

const STATE_FILE_NAME = 'window-state.json';

/** Remembers the window's position, size and maximized state between runs. */
export class WindowStateStore {
  private readonly file: string;

  constructor(dataDir: string) {
    this.file = join(dataDir, STATE_FILE_NAME);
  }

  load(): WindowState {
    let saved: unknown;
    try {
      saved = JSON.parse(readFileSync(this.file, 'utf8'));
    } catch {
      saved = undefined; // first run, or a damaged file: open with the defaults
    }
    return restoreWindowState(
      saved,
      screen.getAllDisplays().map((d) => d.workArea),
    );
  }

  /** Saves the window's state when it closes. */
  track(window: BrowserWindow): void {
    window.on('close', () => {
      const state: WindowState = { ...window.getNormalBounds(), maximized: window.isMaximized() };
      try {
        writeFileSync(this.file, JSON.stringify(state));
      } catch (e) {
        console.warn(`Cannot save the window state: ${(e as Error).message}`);
      }
    });
  }
}
