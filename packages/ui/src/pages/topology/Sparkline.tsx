/** Minimal area sparkline – scales to its own max, draws nothing for < 2 points. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2)
    return (
      <div className="faint" style={{ fontSize: 'var(--fs-xs)' }}>
        collecting samples…
      </div>
    );
  const max = Math.max(...values, 1);
  const w = 100;
  const h = 40;
  const pts = values.map(
    (v, i) => [(i / (values.length - 1)) * w, h - (v / max) * (h - 2) - 1] as const,
  );
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join('');
  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <path className="area" d={`${line}L${w},${h}L0,${h}Z`} />
      <path className="line" d={line} />
    </svg>
  );
}
