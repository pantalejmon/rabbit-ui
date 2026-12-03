import type { Tone } from './tone';

export function StatusDot({
  tone = 'off',
  pulse,
  label,
}: {
  tone?: Tone;
  pulse?: boolean;
  label?: string;
}) {
  return (
    <span
      className={`status-dot status-dot--${tone}${pulse ? ' status-dot--pulse' : ''}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      title={label}
    />
  );
}
