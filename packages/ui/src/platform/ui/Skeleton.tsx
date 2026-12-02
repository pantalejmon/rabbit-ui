export function Skeleton({ width = '4ch' }: { width?: string }) {
  return <span className="skeleton" style={{ width }} aria-hidden />;
}
