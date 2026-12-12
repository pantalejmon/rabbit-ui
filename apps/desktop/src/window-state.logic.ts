import type { Area, WindowState } from './window-state.dto.js';

export const DEFAULT_WINDOW_STATE: WindowState = { width: 1440, height: 900, maximized: false };
export const MIN_WINDOW_WIDTH = 960;
export const MIN_WINDOW_HEIGHT = 600;
/** How much of the window's top edge must be on a screen to drag it back. */
const MIN_VISIBLE_PX = 64;

const isInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value);

function overlap(first: Area, second: Area): Area {
  const left = Math.max(first.x, second.x);
  const top = Math.max(first.y, second.y);
  return {
    x: left,
    y: top,
    width: Math.min(first.x + first.width, second.x + second.width) - left,
    height: Math.min(first.y + first.height, second.y + second.height) - top,
  };
}

/** Whether enough of the window's title bar is on one of `screens` to grab it. */
function reachable(window: Area, screens: readonly Area[]): boolean {
  const titleBar = { ...window, height: MIN_VISIBLE_PX };
  return screens.some((screen) => {
    const visible = overlap(titleBar, screen);
    return visible.width >= MIN_VISIBLE_PX && visible.height > 0;
  });
}

/**
 * The state to open the window with, from what was saved (anything – the file is user data)
 * and the work areas of the screens attached now. A position on a screen that is gone is
 * dropped, so the window never opens out of reach; the size is kept within the screen.
 */
export function restoreWindowState(saved: unknown, screens: readonly Area[]): WindowState {
  if (typeof saved !== 'object' || saved === null) {
    return DEFAULT_WINDOW_STATE;
  }
  const record = saved as Record<string, unknown>;
  if (!isInt(record.width) || !isInt(record.height)) {
    return DEFAULT_WINDOW_STATE;
  }
  const largest = screens.reduce(
    (max, area) => ({
      width: Math.max(max.width, area.width),
      height: Math.max(max.height, area.height),
    }),
    { width: MIN_WINDOW_WIDTH, height: MIN_WINDOW_HEIGHT },
  );
  const size = {
    width: Math.min(Math.max(record.width, MIN_WINDOW_WIDTH), largest.width),
    height: Math.min(Math.max(record.height, MIN_WINDOW_HEIGHT), largest.height),
  };
  const maximized = record.maximized === true;
  if (
    isInt(record.x) &&
    isInt(record.y) &&
    reachable({ x: record.x, y: record.y, ...size }, screens)
  ) {
    return { x: record.x, y: record.y, ...size, maximized };
  }
  return { ...size, maximized };
}
