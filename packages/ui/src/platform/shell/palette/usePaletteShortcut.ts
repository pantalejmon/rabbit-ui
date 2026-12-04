import { useEffect } from 'react';

/** "Cmd" on Apple keyboards, "Ctrl" elsewhere – spelled out, glyphs like ⌘ count as icons. */
export const PALETTE_MODIFIER =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? 'Cmd' : 'Ctrl';

/** Ctrl+K (Cmd+K on a Mac) anywhere toggles the palette – also while typing in a field. */
export function usePaletteShortcut(toggle: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        // browsers use it to focus their own search bar
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
}
