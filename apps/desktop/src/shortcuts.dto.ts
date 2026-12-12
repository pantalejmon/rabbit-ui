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
