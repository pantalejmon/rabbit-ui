import { naturalCompare } from '@platform/format/format.util';
import { Drawer } from '@platform/ui/Drawer';
import type { Topology, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import { ArrowRightLeft, Inbox } from 'lucide-react';
import { useMemo, useState } from 'react';
import { canBind } from '../canvas/connection-rules.logic';
import type { BindingEnd } from './binding-picker.dto';
import type { JSX } from 'react';

/** Listed at most – typing narrows the rest. */
const MAX_LISTED = 100;

/**
 * The other end of a new binding, picked from a list – the way to bind without dragging across
 * the canvas, from the keyboard or between objects far apart (docs/editing.md#bindings).
 */
export function BindingPicker({
  topology,
  fixed,
  end,
  onPick,
  onClose,
}: {
  topology: Topology;
  fixed: TopologyNode;
  /** `source`: `fixed` is the exchange the binding starts at; `target`: where it ends. */
  end: BindingEnd;
  onPick: (source: TopologyNode, target: TopologyNode) => void;
  onClose: () => void;
}): JSX.Element {
  const [filter, setFilter] = useState('');
  const candidates = useMemo(
    () =>
      topology.nodes
        .filter((node) => (end === 'source' ? canBind(fixed, node) : canBind(node, fixed)))
        .sort((leftNode, rightNode) =>
          naturalCompare(displayName(leftNode), displayName(rightNode)),
        ),
    [topology, fixed, end],
  );
  const needle = filter.trim().toLowerCase();
  const matching = needle
    ? candidates.filter((candidate) => displayName(candidate).toLowerCase().includes(needle))
    : candidates;
  const shown = matching.slice(0, MAX_LISTED);
  const pick = (other: TopologyNode) =>
    end === 'source' ? onPick(fixed, other) : onPick(other, fixed);

  return (
    <Drawer
      title="New binding"
      subtitle={
        end === 'source'
          ? `From ${displayName(fixed)} (${fixed.type}) to…`
          : `From an exchange to ${fixed.kind} ${displayName(fixed)}`
      }
      onClose={onClose}
    >
      <form
        className="form-section"
        onSubmit={(event) => {
          event.preventDefault();
          if (shown[0]) {
            pick(shown[0]);
          }
        }}
      >
        <input
          className="input"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder={end === 'source' ? 'Queue or exchange name' : 'Exchange name'}
          aria-label={end === 'source' ? 'Find the destination' : 'Find the source exchange'}
          autoFocus
        />
        <p className="field__hint">
          {matching.length === 0
            ? 'Nothing matches.'
            : matching.length > MAX_LISTED
              ? `${MAX_LISTED} of ${matching.length} shown – type to narrow. Enter picks the first.`
              : 'Enter picks the first one.'}
        </p>
      </form>
      <ul className="edge-list" aria-label="Candidates">
        {shown.map((node) => (
          <li key={node.id}>
            <button onClick={() => pick(node)}>
              {node.kind === 'queue' ? <Inbox aria-hidden /> : <ArrowRightLeft aria-hidden />}
              <span className="edge-list__name mono">{displayName(node)}</span>
              <span className="text-3 small">{node.type}</span>
            </button>
          </li>
        ))}
      </ul>
    </Drawer>
  );
}
