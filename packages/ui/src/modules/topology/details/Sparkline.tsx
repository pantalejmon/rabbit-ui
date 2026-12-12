import type { JSX } from 'react';
const VIEW_WIDTH = 100;
const VIEW_HEIGHT = 40;

/**
 * Area sparkline from zero to the series' maximum, with the range printed underneath. A flat
 * series is a line across the middle (an area up to the top would read as "full"); it needs at
 * least two samples.
 */
export function Sparkline({
  values,
  label,
  format,
}: {
  values: number[];
  label: string;
  format: (value: number) => string;
}): JSX.Element {
  if (values.length < 2) {
    return <p className="text-2 small">Collecting samples…</p>;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const flat = min === max;
  const toY = (value: number) =>
    flat ? VIEW_HEIGHT / 2 : VIEW_HEIGHT - (value / max) * (VIEW_HEIGHT - 2) - 1;
  const line = values
    .map((value, index) => {
      const pointX = (index / (values.length - 1)) * VIEW_WIDTH;
      return `${index ? 'L' : 'M'}${pointX.toFixed(2)},${toY(value).toFixed(2)}`;
    })
    .join('');
  return (
    <div className="sparkline">
      <svg
        className="sparkline__chart"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label}: ${flat ? `steady at ${format(max)}` : `from ${format(min)} to ${format(max)}`}`}
      >
        {!flat && (
          <path
            className="sparkline__area"
            d={`${line}L${VIEW_WIDTH},${VIEW_HEIGHT}L0,${VIEW_HEIGHT}Z`}
          />
        )}
        <path className="sparkline__line" d={line} />
      </svg>
      <p className="sparkline__scale" aria-hidden="true">
        {flat ? (
          <span>Steady at {format(max)}</span>
        ) : (
          <>
            <span>Min {format(min)}</span>
            <span>Max {format(max)}</span>
          </>
        )}
      </p>
    </div>
  );
}
