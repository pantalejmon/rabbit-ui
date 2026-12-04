/**
 * Outside macOS the window has no menu (docs/desktop.md#window); these are the shortcuts its
 * View menu used to give. Copy, paste and the like work without a menu there.
 */
export type WindowAction =
  'reload' | 'zoom-in' | 'zoom-out' | 'zoom-reset' | 'toggle-full-screen' | 'toggle-dev-tools';

/** The fields of Electron's `Input` (`before-input-event`) a shortcut depends on. */
export interface KeyInput {
  type: string;
  key: string;
  control: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

/** The action of a key press in the window, if it is one of the shortcuts. */
export function windowShortcut(input: KeyInput): WindowAction | undefined {
  if (input.type !== 'keyDown' || input.alt || input.meta) {
    return undefined;
  }
  const key = input.key.toLowerCase();
  if (!input.control) {
    if (key === 'f5' && !input.shift) {
      return 'reload';
    }
    if (key === 'f11' && !input.shift) {
      return 'toggle-full-screen';
    }
    if (key === 'f12' && !input.shift) {
      return 'toggle-dev-tools';
    }
    return undefined;
  }
  if (input.shift) {
    return key === 'i' ? 'toggle-dev-tools' : key === '+' ? 'zoom-in' : undefined;
  }
  switch (key) {
    case 'r':
      return 'reload';
    case '=':
    case '+':
      return 'zoom-in';
    case '-':
      return 'zoom-out';
    case '0':
      return 'zoom-reset';
    default:
      return undefined;
  }
}
