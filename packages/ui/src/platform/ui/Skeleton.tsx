import type { JSX } from 'react';
export function Skeleton({ width = '4ch' }: { width?: string }): JSX.Element {
  return <span className="skeleton" style={{ width }} aria-hidden />;
}
