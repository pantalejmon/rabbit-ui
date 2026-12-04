import { EdgeSwatch } from './EdgeSwatch';

export function Legend() {
  return (
    <div className="topo__legend" aria-label="Legend">
      <span>
        <span className="legend-node legend-node--exchange" aria-hidden /> Exchange
      </span>
      <span>
        <span className="legend-node legend-node--queue" aria-hidden /> Queue
      </span>
      <span>
        <span className="legend-node legend-node--warn" aria-hidden /> Messages without consumer
      </span>
      <span>
        <EdgeSwatch kind="binding" /> Binding
      </span>
      <span>
        <EdgeSwatch kind="dead-letter" /> Dead-letter
      </span>
      <span>
        <EdgeSwatch kind="alternate" /> Alternate exchange
      </span>
      <span>
        <EdgeSwatch kind="shovel" /> Shovel
      </span>
      <span>
        <EdgeSwatch kind="federation" /> Federation
      </span>
    </div>
  );
}
