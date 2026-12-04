import { EdgeSwatch } from './EdgeSwatch';

/** What the canvas colours and line styles mean; the clients layer only when it is shown. */
export function Legend({ clients = false }: { clients?: boolean }) {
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
      {clients && (
        <>
          <span>
            <span className="legend-node legend-node--client" aria-hidden /> Client
          </span>
          <span>
            <EdgeSwatch kind="publish" /> Publishes
          </span>
          <span>
            <EdgeSwatch kind="consume" /> Consumes
          </span>
        </>
      )}
    </div>
  );
}
