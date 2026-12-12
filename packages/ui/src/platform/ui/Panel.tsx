import type { ReactNode } from 'react';
import type { JSX } from 'react';

export function Panel({
  title,
  meta,
  flush,
  children,
  className = '',
}: {
  title: ReactNode;
  /** Right-aligned header content: counts, actions. */
  meta?: ReactNode;
  /** No body padding – for tables and lists that bring their own. */
  flush?: boolean;
  children: ReactNode;
  className?: string;
}): JSX.Element {
  return (
    <section className={`panel ${className}`}>
      <header className="panel__header">
        <h2 className="panel__title">{title}</h2>
        {meta && <div className="panel__meta">{meta}</div>}
      </header>
      <div className={flush ? 'panel__body panel__body--flush' : 'panel__body'}>{children}</div>
    </section>
  );
}
