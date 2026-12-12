import type { ReactNode } from 'react';
import type { JSX } from 'react';

export function Stat({
  label,
  value,
  unit,
  sub,
  aside,
}: {
  label: string;
  value: ReactNode;
  unit?: string | undefined;
  sub?: ReactNode;
  aside?: ReactNode;
}): JSX.Element {
  return (
    <div className="stat">
      <div className="stat__label">
        <span>{label}</span>
        {aside}
      </div>
      <div className="stat__value">
        {value}
        {unit && <span className="stat__unit">{unit}</span>}
      </div>
      {sub && <div className="stat__sub">{sub}</div>}
    </div>
  );
}
