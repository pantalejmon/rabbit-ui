/** Where the window was, as saved between runs. */
export interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized: boolean;
}

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_WINDOW_STATE: WindowState = { width: 1440, height: 900, maximized: false };
export const MIN_WINDOW_WIDTH = 960;
export const MIN_WINDOW_HEIGHT = 600;
/** How much of the window's top edge must be on a screen to drag it back. */
const MIN_VISIBLE_PX = 64;

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

function overlap(a: Area, b: Area): Area {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return {
    x,
    y,
    width: Math.min(a.x + a.width, b.x + b.width) - x,
    height: Math.min(a.y + a.height, b.y + b.height) - y,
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
  const s = saved as Record<string, unknown>;
  if (!isInt(s.width) || !isInt(s.height)) {
    return DEFAULT_WINDOW_STATE;
  }
  const largest = screens.reduce(
    (max, a) => ({ width: Math.max(max.width, a.width), height: Math.max(max.height, a.height) }),
    { width: MIN_WINDOW_WIDTH, height: MIN_WINDOW_HEIGHT },
  );
  const size = {
    width: Math.min(Math.max(s.width, MIN_WINDOW_WIDTH), largest.width),
    height: Math.min(Math.max(s.height, MIN_WINDOW_HEIGHT), largest.height),
  };
  const maximized = s.maximized === true;
  if (isInt(s.x) && isInt(s.y) && reachable({ x: s.x, y: s.y, ...size }, screens)) {
    return { x: s.x, y: s.y, ...size, maximized };
  }
  return { ...size, maximized };
}
