import { useEffect } from 'react';

/** "Cmd" on Apple keyboards, "Ctrl" elsewhere – spelled out, glyphs like ⌘ count as icons. */
export const PALETTE_MODIFIER =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? 'Cmd' : 'Ctrl';

/** Ctrl+K (Cmd+K on a Mac) anywhere toggles the palette – also while typing in a field. */
export function usePaletteShortcut(toggle: () => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'k'
      ) {
        // browsers use it to focus their own search bar
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
}
