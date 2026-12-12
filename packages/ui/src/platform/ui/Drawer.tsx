import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { JSX } from 'react';

/** Side sheet for editors. Closes on Escape and on the scrim. */
export function Drawer({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide,
  flush,
  headerActions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** No body padding – for editors with their own columns. */
  flush?: boolean;
  headerActions?: ReactNode;
}): JSX.Element {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside
        className={wide ? 'drawer drawer--wide' : 'drawer'}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
      >
        <header className="drawer__header">
          <div className="drawer__title">
            <h2>{title}</h2>
            {subtitle && <span>{subtitle}</span>}
          </div>
          <span style={{ flex: 1 }} />
          {headerActions}
          <button className="btn btn--ghost btn--icon" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </header>
        <div className={flush ? 'drawer__body drawer__body--flush' : 'drawer__body'}>
          {children}
        </div>
        {footer && <footer className="drawer__footer">{footer}</footer>}
      </aside>
    </>
  );
}
