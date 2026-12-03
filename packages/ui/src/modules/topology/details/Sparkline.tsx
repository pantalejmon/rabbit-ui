const VIEW_WIDTH = 100;
const VIEW_HEIGHT = 40;

/** Area sparkline scaled to its own maximum; needs at least two samples. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) {
    return <p className="text-3 small">Collecting samples…</p>;
  }
  const max = Math.max(...values, 1);
  const points = values.map(
    (v, i) =>
      [
        (i / (values.length - 1)) * VIEW_WIDTH,
        VIEW_HEIGHT - (v / max) * (VIEW_HEIGHT - 2) - 1,
      ] as const,
  );
  const line = points
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`)
    .join('');
  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <path
        className="sparkline__area"
        d={`${line}L${VIEW_WIDTH},${VIEW_HEIGHT}L0,${VIEW_HEIGHT}Z`}
      />
      <path className="sparkline__line" d={line} />
    </svg>
  );
}
