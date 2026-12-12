import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WINDOW_STATE,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  restoreWindowState,
} from '../src/window-state.logic.js';

const LAPTOP = { x: 0, y: 0, width: 1512, height: 944 };
const RIGHT_MONITOR = { x: 1512, y: 0, width: 2560, height: 1415 };

describe('restoreWindowState', () => {
  it('reopens where the window was', () => {
    const saved = { x: 100, y: 50, width: 1200, height: 800, maximized: false };
    expect(restoreWindowState(saved, [LAPTOP])).toEqual(saved);
  });

  it('keeps the maximized state', () => {
    const saved = { x: 0, y: 0, width: 1200, height: 800, maximized: true };
    expect(restoreWindowState(saved, [LAPTOP]).maximized).toBe(true);
  });

  it('forgets a position on a monitor that is gone, keeping the size it can', () => {
    const saved = { x: 2000, y: 100, width: 2400, height: 1300, maximized: false };
    expect(restoreWindowState(saved, [LAPTOP, RIGHT_MONITOR])).toEqual(saved);
    expect(restoreWindowState(saved, [LAPTOP])).toEqual({
      width: LAPTOP.width,
      height: LAPTOP.height,
      maximized: false,
    });
  });

  it('forgets a position whose title bar is out of reach', () => {
    const aboveTheScreen = { x: 100, y: -500, width: 1200, height: 800, maximized: false };
    expect(restoreWindowState(aboveTheScreen, [LAPTOP])).not.toHaveProperty('x');
    const barelyOnScreen = { x: LAPTOP.width - 10, y: 0, width: 1200, height: 800 };
    expect(restoreWindowState(barelyOnScreen, [LAPTOP])).not.toHaveProperty('x');
  });

  it('keeps the window at least the minimum size', () => {
    const tiny = { x: 0, y: 0, width: 10, height: 10, maximized: false };
    expect(restoreWindowState(tiny, [LAPTOP])).toMatchObject({
      width: MIN_WINDOW_WIDTH,
      height: MIN_WINDOW_HEIGHT,
    });
  });

  it('opens with the defaults for anything that is not a saved state', () => {
    for (const saved of [
      undefined,
      null,
      'x',
      [],
      {},
      { width: '1200', height: 800 },
      { width: 1.5, height: 800 },
    ]) {
      expect(restoreWindowState(saved, [LAPTOP]), JSON.stringify(saved)).toEqual(
        DEFAULT_WINDOW_STATE,
      );
    }
  });
});
