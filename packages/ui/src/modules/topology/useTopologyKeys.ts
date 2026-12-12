import { useEffect, type RefObject } from 'react';

/** "/" focuses the search; Escape leaves a field, then closes the panel, then clears the focus. */
export function useTopologyKeys(
  searchRef: RefObject<HTMLInputElement | null>,
  onEscape: () => void,
): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = !!target.closest('input, textarea, select');
      if (event.key === '/' && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === 'Escape') {
        if (typing) {
          target.blur();
        } else if (!document.querySelector('[role="dialog"], [role="alertdialog"]')) {
          // open drawers and dialogs handle their own Escape
          onEscape();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [searchRef, onEscape]);
}
