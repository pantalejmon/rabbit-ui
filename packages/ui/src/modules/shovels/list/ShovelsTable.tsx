import { ArrowRight, Copy, RotateCcw } from 'lucide-react';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { ShovelRow } from '@rabbit-ui/core/shovels/list.dto';
import { explainShovelReason, failedEndpoint } from '@rabbit-ui/core/shovels/reasons.logic';
import { fmtInt } from '@platform/format/format.util';
import { ManagedBadge } from '@platform/connections/ManagedByKubernetes';
import { Badge } from '@platform/ui/Badge';
import { StatusDot } from '@platform/ui/StatusDot';
import { summarize } from './describe.logic';
import { isStarting, STATE_LABEL, STATE_TONE } from '../shovel-state.logic';
import type { EndpointSummary } from './describe.dto';
import type { JSX } from 'react';

export const shovelKey = (row: Pick<ShovelRow, 'vhost' | 'name'>): string =>
  `${row.vhost}/${row.name}`;

export function ShovelsTable({
  rows,
  connections,
  selected,
  onSelectedChange,
  readOnly,
  onOpen,
  onRestart,
  onClone,
  managedOf,
}: {
  rows: ShovelRow[];
  /** The Kubernetes resource declaring a shovel, if any. */
  managedOf: (row: ShovelRow) => ManagedObject | undefined;
  connections: readonly ConnectionSummary[];
  selected: ReadonlySet<string>;
  onSelectedChange: (selected: ReadonlySet<string>) => void;
  readOnly: boolean;
  onOpen: (row: ShovelRow) => void;
  onRestart: (row: ShovelRow) => void;
  onClone: (row: ShovelRow) => void;
}): JSX.Element {
  const allSelected = rows.length > 0 && rows.every((row) => selected.has(shovelKey(row)));
  const toggle = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onSelectedChange(next);
  };

  return (
    <div className="table-wrap">
      <table className="table table--top">
        <thead>
          <tr>
            <th className="cell-check">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() =>
                  onSelectedChange(allSelected ? new Set() : new Set(rows.map(shovelKey)))
                }
                aria-label="Select all shovels"
              />
            </th>
            <th>Name</th>
            <th>State</th>
            <th>Source</th>
            <th aria-hidden />
            <th>Destination</th>
            <th className="r">Forwarded</th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const summary = summarize(row, connections);
            const explanation =
              row.state === 'terminated' ? explainShovelReason(row.status?.reason) : undefined;
            return (
              <tr key={shovelKey(row)} className="is-clickable" onClick={() => onOpen(row)}>
                <td className="cell-check" onClick={(event) => event.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selected.has(shovelKey(row))}
                    onChange={() => toggle(shovelKey(row))}
                    aria-label={`Select ${row.name}`}
                  />
                </td>
                <td>
                  <button className="link-button cell-primary" onClick={() => onOpen(row)}>
                    {row.name}
                    {row.type === 'static' && <Badge>Static</Badge>}
                  </button>{' '}
                  <ManagedBadge object={managedOf(row)} />
                  <div className="cell-secondary">Virtual host {row.vhost}</div>
                </td>
                <td>
                  <span className="cell-primary nowrap">
                    <StatusDot tone={STATE_TONE[row.state]} pulse={isStarting(row.state)} />{' '}
                    {STATE_LABEL[row.state]}
                  </span>
                  {explanation && (
                    <div className="cell-secondary text-err">
                      {explanation.title}
                      {failedEndpoint(row.definition, explanation.side) &&
                        ` – ${failedEndpoint(row.definition, explanation.side)}`}
                    </div>
                  )}
                </td>
                <td>
                  {summary ? (
                    <Endpoint endpoint={summary.src} />
                  ) : (
                    <span className="text-3">—</span>
                  )}
                </td>
                <td className="text-3" aria-hidden>
                  <ArrowRight />
                </td>
                <td>
                  {summary ? (
                    <Endpoint endpoint={summary.dest} />
                  ) : (
                    <span className="text-3">—</span>
                  )}
                </td>
                <td className="r num">
                  {row.status?.forwarded !== undefined ? fmtInt(row.status.forwarded) : '—'}
                </td>
                <td className="r nowrap" onClick={(event) => event.stopPropagation()}>
                  {row.type === 'dynamic' && (
                    <>
                      <button
                        className="btn btn--ghost btn--icon btn--sm"
                        title="Restart"
                        aria-label={`Restart ${row.name}`}
                        disabled={readOnly}
                        onClick={() => onRestart(row)}
                      >
                        <RotateCcw />
                      </button>
                      <button
                        className="btn btn--ghost btn--icon btn--sm"
                        title="Duplicate"
                        aria-label={`Duplicate ${row.name}`}
                        disabled={readOnly || !row.definition}
                        onClick={() => onClone(row)}
                      >
                        <Copy />
                      </button>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Endpoint({ endpoint }: { endpoint: EndpointSummary }) {
  return (
    <div>
      <div>
        <span className="text-2">{endpoint.object}</span>{' '}
        <span className="mono">{endpoint.name || 'server-named'}</span>
      </div>
      <div className="cell-secondary">
        {endpoint.broker}, virtual host {endpoint.vhost}
      </div>
    </div>
  );
}
