import { ArrowLeft, ArrowLeftRight, ArrowRight, FlaskConical } from 'lucide-react';
import type { Direction } from '@rabbit-ui/core/topology/graph.dto';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { fmtInt } from '@platform/format/format.util';
import { PanelSection } from './SidePanel';
import type { FocusState } from '../view-graph.dto';
import type { JSX } from 'react';

const DEPTHS = [1, 2, 3] as const;
const DEFAULT_DEPTH = 2;
const DIRECTIONS: ReadonlyArray<{ value: Direction; label: string; icon: typeof ArrowLeft }> = [
  { value: 'upstream', label: 'Upstream', icon: ArrowLeft },
  { value: 'both', label: 'Both ways', icon: ArrowLeftRight },
  { value: 'downstream', label: 'Downstream', icon: ArrowRight },
];

/** Show only the neighbourhood of a node, a number of hops in one or both directions. */
export function FocusControls({
  node,
  sizes,
  focus,
  onFocus,
  onSimulate,
}: {
  node: TopologyNode;
  /** Objects a focus of 1, 2 and 3 hops shows – on the whole graph, not the focused part. */
  sizes: readonly number[] | undefined;
  focus: FocusState | null;
  onFocus: (focus: FocusState | null) => void;
  onSimulate: (exchangeId: string) => void;
}): JSX.Element {
  const focused = focus?.nodeId === node.id;
  return (
    <PanelSection
      title="Focus"
      meta={
        focused ? (
          <button className="btn btn--ghost btn--sm" onClick={() => onFocus(null)}>
            Show all
          </button>
        ) : undefined
      }
    >
      <div className="focus-row">
        <div className="segmented" role="group" aria-label="Hops">
          {DEPTHS.map((depth) => (
            <button
              key={depth}
              aria-pressed={focused && focus.depth === depth}
              onClick={() =>
                onFocus({ nodeId: node.id, depth, direction: focus?.direction ?? 'both' })
              }
            >
              {depth} {depth === 1 ? 'hop' : 'hops'}
              {sizes?.[depth - 1] !== undefined && (
                <span className="focus-count" aria-label={`, ${sizes[depth - 1]} objects`}>
                  {' '}
                  {fmtInt(sizes[depth - 1])}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Direction">
          {DIRECTIONS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              aria-pressed={focused && focus.direction === value}
              aria-label={label}
              title={label}
              onClick={() =>
                onFocus({ nodeId: node.id, depth: focus?.depth ?? DEFAULT_DEPTH, direction: value })
              }
            >
              <Icon size={14} />
            </button>
          ))}
        </div>
      </div>
      {node.kind === 'exchange' && !node.missing && (
        <button className="btn btn--sm" onClick={() => onSimulate(node.id)}>
          <FlaskConical /> Simulate a message from here
        </button>
      )}
    </PanelSection>
  );
}
