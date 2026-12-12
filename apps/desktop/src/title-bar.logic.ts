import type { TitleBarOverlay } from './title-bar.dto.js';

/**
 * The window has no system title bar: the UI's top bar takes its place, and Electron draws the
 * window buttons over its end (docs/desktop.md#window). These are the buttons' colours.
 */

/** Height of the UI's top bar – `--topbar-h` in packages/ui/src/platform/styles/tokens.css. */
export const TITLE_BAR_HEIGHT_PX = 52;

/** The top bar of the dark theme, the UI's default, until the page says otherwise. */
const DEFAULT_BACKGROUND = '#16171b';
/** `--text-1` of the dark and the light theme. */
const SYMBOL_ON_DARK = '#ececef';
const SYMBOL_ON_LIGHT = '#17181c';
/** Relative luminance above which a background counts as light (between black and white). */
const LIGHT_LUMINANCE = 0.5;
const HEX_COLOUR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Relative luminance (WCAG) of a `#rgb` or `#rrggbb` colour. */
function luminance(hex: string): number {
  const digits = hex.slice(1);
  const full = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits;
  const [red, green, blue] = [0, 2, 4].map((offset) => {
    const channel = parseInt(full.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * The window buttons for a top bar of `background` – the page's `theme-color`, which the UI
 * sets to its top bar's colour. Anything but a hex colour keeps the default.
 */
export function titleBarOverlay(background: string | null): TitleBarOverlay {
  const color =
    background !== null && HEX_COLOUR.test(background)
      ? background.toLowerCase()
      : DEFAULT_BACKGROUND;
  return {
    color,
    symbolColor: luminance(color) > LIGHT_LUMINANCE ? SYMBOL_ON_LIGHT : SYMBOL_ON_DARK,
    height: TITLE_BAR_HEIGHT_PX,
  };
}
