import type { ReactNode } from 'react';
import type { JSX } from 'react';

/** A labelled form control with optional hint and error. Renders a <label>, so clicking the text focuses the input. */
export function Field({
  label,
  hint,
  error,
  optional,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  optional?: boolean;
  className?: string | undefined;
  children: ReactNode;
}): JSX.Element {
  return (
    <label className={`field ${className ?? ''}`}>
      <span className="field__label">
        <span>{label}</span>
        {optional && <span className="field__optional">Optional</span>}
      </span>
      {children}
      {error && <span className="field__error">{error}</span>}
      {hint && <span className="field__hint">{hint}</span>}
    </label>
  );
}
