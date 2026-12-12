import { isCollapsed } from '@rabbit-ui/core/topology/grouping.logic';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { Handle, Position, useConnection } from '@xyflow/react';
import type { CSSProperties, ReactNode } from 'react';
import { canBind } from './connection-rules.logic';
import { diffFlag, managedFlag, nodeFlags } from './node-model.logic';
import type { GraphNode } from './node-model.dto';
import { useCanvas } from './useCanvas';
import type { JSX } from 'react';

/** Card around every graph node: handles, the coloured edge, highlight and dimming. */
export function NodeFrame({
  node,
  className,
  size,
  children,
}: {
  node: TopologyNode;
  className: string;
  size: { width: number; height: number };
  children: ReactNode;
}): JSX.Element {
  const { highlight, marks } = useCanvas();
  // while a binding is drawn: the exchange it starts at; changes only when a drag starts or ends
  const bindingFrom = useConnection((connectionState) =>
    connectionState.inProgress
      ? (connectionState.fromNode as unknown as GraphNode).data.node
      : null,
  );
  const dropTarget = bindingFrom !== null && canBind(bindingFrom, node);
  const dim = bindingFrom ? false : highlight ? !highlight.nodes.has(node.id) : false;
  const hit = highlight ? highlight.nodes.has(node.id) && highlight.edges.size > 0 : false;
  return (
    <div
      className={`tnode ${className}`}
      style={{ '--w': `${size.width}px`, '--h': `${size.height}px` } as CSSProperties}
      data-dim={dim}
      data-hit={hit}
      data-diff={marks?.[node.id]?.status}
      data-drop-target={dropTarget || undefined}
    >
      {/* connectable only in edit mode (nodesConnectable); bindings start at exchanges and
          end on the card (TopologyCanvas) or its left handle, which starts nothing */}
      <Handle
        type="target"
        position={Position.Left}
        isConnectableStart={false}
        isConnectable={node.kind !== 'remote' && !node.missing ? undefined : false}
      />
      <div className="tnode__body">{children}</div>
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={
          node.kind === 'exchange' && node.name !== '' && !node.missing ? undefined : false
        }
      />
    </div>
  );
}

/** Type line with flags: "topic  AE  Internal". */
export function NodeHead({ node, kind }: { node: TopologyNode; kind: string }): JSX.Element {
  const { marks, managed } = useCanvas();
  const members = isCollapsed(node) ? node.group.memberIds.length : 0;
  const flags = [
    diffFlag(marks?.[node.id]?.status),
    managedFlag(node, managed),
    ...nodeFlags(node),
  ];
  return (
    <div className="tnode__head">
      <span className="tnode__kind">{kind}</span>
      {members > 0 && <span className="tnode__count">{members} objects</span>}
      <span className="tnode__flags">
        {flags
          .filter((flag) => flag !== undefined)
          .map((flag) => (
            <span
              key={flag.label}
              className={flag.tone ? `tnode__flag tnode__flag--${flag.tone}` : 'tnode__flag'}
              title={flag.title}
            >
              {flag.label}
            </span>
          ))}
      </span>
    </div>
  );
}
