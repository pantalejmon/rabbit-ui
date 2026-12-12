import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { StatusDot } from '@platform/ui/StatusDot';
import type { JSX } from 'react';

/** Problems found in the topology (missing targets, cycles …); clicking one selects the object. */
export function FindingsPanel({
  warnings,
  onSelectNode,
}: {
  warnings: Topology['warnings'];
  onSelectNode: (id: string) => void;
}): JSX.Element {
  return (
    <ul className="topo__findings" aria-label="Findings">
      {warnings.map((warning, index) => {
        const target = warning.nodeIds[0];
        return (
          <li key={index}>
            <button
              className="topo__finding"
              onClick={() => target && onSelectNode(target)}
              disabled={!target}
            >
              <StatusDot tone={warning.code === 'missing-target' ? 'err' : 'warn'} />
              <span>{warning.message}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
