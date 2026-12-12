import type { EdgeKind } from '@rabbit-ui/core/topology/model.dto';
import type { JSX } from 'react';

const STROKE: Record<EdgeKind, string> = {
  binding: 'var(--text-3)',
  'dead-letter': 'var(--err)',
  alternate: 'var(--warn)',
  shovel: 'var(--cat-shovel)',
  federation: 'var(--cat-federation)',
  publish: 'var(--cat-client)',
  consume: 'var(--cat-client)',
};

const DASH: Record<EdgeKind, string | undefined> = {
  binding: undefined,
  'dead-letter': '4 3',
  alternate: '1.5 3',
  shovel: '6 2',
  federation: '6 2 1.5 2',
  publish: undefined,
  consume: '3 2',
};

/** A short line drawn like the edge kind on the canvas – colour and dash, so it does not rely on colour alone. */
export function EdgeSwatch({ kind }: { kind: EdgeKind }): JSX.Element {
  return (
    <svg width="16" height="8" aria-hidden className="edge-swatch">
      <path
        d="M0 4 H16"
        stroke={STROKE[kind]}
        strokeWidth={kind === 'shovel' || kind === 'federation' ? 2 : 1.5}
        strokeDasharray={DASH[kind]}
      />
    </svg>
  );
}
