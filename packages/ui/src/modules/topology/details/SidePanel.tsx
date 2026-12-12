import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import type { JSX } from 'react';

/** Panel docked to the right of the canvas (details, simulator). */
export function SidePanel({
  label,
  header,
  actions,
  onClose,
  children,
}: {
  label: string;
  header: ReactNode;
  /** Small buttons beside the close button. */
  actions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}): JSX.Element {
  return (
    <aside className="topo__panel" aria-label={label}>
      <header className="topo__panel-head">
        <div className="topo__panel-title">{header}</div>
        {actions}
        <button
          className="btn btn--ghost btn--icon btn--sm"
          onClick={onClose}
          aria-label={`Close ${label.toLowerCase()}`}
          title="Close"
        >
          <X />
        </button>
      </header>
      <div className="topo__panel-body">{children}</div>
    </aside>
  );
}

/** A titled block inside a side panel. */
export function PanelSection({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="topo__section">
      <header className="topo__section-head">
        <h3>{title}</h3>
        {meta !== undefined && <span>{meta}</span>}
      </header>
      {children}
    </section>
  );
}
