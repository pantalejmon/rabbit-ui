import type { ReactNode } from 'react';
import type { JSX } from 'react';

export function Meter({
  percent,
  limitPercent,
  label,
  level,
}: {
  percent: number | undefined;
  /** Marks a threshold (e.g. the disk alarm) on the track. */
  limitPercent?: number | undefined;
  label: ReactNode;
  level?: 'ok' | 'warn' | 'err' | undefined;
}): JSX.Element {
  return (
    <div className="meter" data-level={level}>
      <div
        className="meter__track"
        role="meter"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="meter__fill" style={{ width: `${percent ?? 0}%` }} />
        {limitPercent !== undefined && (
          <div
            className="meter__limit"
            style={{ left: `${limitPercent}%` }}
            title="Alarm threshold"
          />
        )}
      </div>
      <span className="meter__value">{label}</span>
    </div>
  );
}
