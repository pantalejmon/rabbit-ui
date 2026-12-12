import type { Tone } from './tone.dto';
import type { JSX } from 'react';

export function StatusDot({
  tone = 'off',
  pulse,
  label,
}: {
  tone?: Tone;
  pulse?: boolean;
  label?: string;
}): JSX.Element {
  return (
    <span
      className={`status-dot status-dot--${tone}${pulse ? ' status-dot--pulse' : ''}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      title={label}
    />
  );
}
