import { RotateCcw } from 'lucide-react';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type {
  PolicyUse,
  UpstreamRow,
  UpstreamSetRow,
} from '@rabbit-ui/core/federation/overview.dto';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { FederationLink } from '@rabbit-ui/core/management/resources.dto';
import { brokerOf } from '@modules/shovels/list/describe.logic';
import { ManagedBadge } from '@platform/connections/ManagedByKubernetes';
import { StatusDot } from '@platform/ui/StatusDot';
import { linkLabel, linksSummary, linkTarget, linkTone } from './link-state.logic';
import type { JSX } from 'react';

function firstUri(definition: Record<string, unknown>): string | undefined {
  const uri = definition['uri'];
  return Array.isArray(uri) ? String(uri[0]) : typeof uri === 'string' ? uri : undefined;
}

/** The policies that use an upstream or a set, or a hint that nothing does yet. */
function PolicyList({ policies }: { policies: readonly PolicyUse[] }) {
  if (policies.length === 0) {
    return <span className="text-3">No policy</span>;
  }
  return (
    <ul className="fed-list">
      {policies.map((policy) => (
        <li key={policy.name}>
          <span className="mono">{policy.name}</span>
          <div className="cell-secondary">
            {policy.applyTo} matching <span className="mono">{policy.pattern}</span>
            {policy.viaSet !== undefined && <> via set {policy.viaSet}</>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function UpstreamsTable({
  rows,
  connections,
  onOpen,
  managedOf,
}: {
  rows: readonly UpstreamRow[];
  connections: readonly ConnectionSummary[];
  onOpen: (row: UpstreamRow) => void;
  /** The Kubernetes resource declaring an upstream, if any. */
  managedOf: (row: UpstreamRow) => ManagedObject | undefined;
}): JSX.Element {
  return (
    <div className="table-wrap">
      <table className="table table--top">
        <thead>
          <tr>
            <th>Name</th>
            <th>Upstream broker</th>
            <th>Links</th>
            <th>Used by</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const broker = brokerOf(firstUri(row.definition), connections);
            const links = linksSummary(row.links);
            const exchange = row.definition['exchange'];
            const queue = row.definition['queue'];
            return (
              <tr
                key={`${row.vhost}/${row.name}`}
                className="is-clickable"
                onClick={() => onOpen(row)}
              >
                <td>
                  <button className="link-button cell-primary" onClick={() => onOpen(row)}>
                    {row.name}
                  </button>{' '}
                  <ManagedBadge object={managedOf(row)} />
                  <div className="cell-secondary">Virtual host {row.vhost}</div>
                </td>
                <td>
                  <div>{broker.broker}</div>
                  <div className="cell-secondary">
                    Virtual host {broker.vhost}
                    {typeof exchange === 'string' && <>, exchange {exchange}</>}
                    {typeof queue === 'string' && <>, queue {queue}</>}
                  </div>
                </td>
                <td className="nowrap">
                  <StatusDot tone={links.tone} /> {links.text}
                </td>
                <td>
                  <PolicyList policies={row.policies} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function UpstreamSetsTable({
  rows,
  onOpen,
}: {
  rows: readonly UpstreamSetRow[];
  onOpen: (row: UpstreamSetRow) => void;
}): JSX.Element {
  return (
    <div className="table-wrap">
      <table className="table table--top">
        <thead>
          <tr>
            <th>Name</th>
            <th>Upstreams</th>
            <th>Used by</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={`${row.vhost}/${row.name}`}
              className="is-clickable"
              onClick={() => onOpen(row)}
            >
              <td>
                <button className="link-button cell-primary" onClick={() => onOpen(row)}>
                  {row.name}
                </button>
                <div className="cell-secondary">Virtual host {row.vhost}</div>
              </td>
              <td>
                <ul className="fed-list">
                  {row.definition.map((member, index) => {
                    const name = String(member['upstream'] ?? '');
                    const overrides = (['exchange', 'queue'] as const)
                      .filter((key) => typeof member[key] === 'string')
                      .map((key) => `${key} ${String(member[key])}`);
                    return (
                      <li key={index}>
                        <span className="mono">{name}</span>
                        {overrides.length > 0 && (
                          <span className="text-2">, {overrides.join(', ')}</span>
                        )}
                        {row.missing.includes(name) && (
                          <span className="text-warn"> – does not exist</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </td>
              <td>
                <PolicyList policies={row.policies} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LinksTable({
  links,
  readOnly,
  onRestart,
}: {
  links: readonly FederationLink[];
  readOnly: boolean;
  onRestart: (link: FederationLink) => void;
}): JSX.Element {
  return (
    <div className="table-wrap">
      <table className="table table--top">
        <thead>
          <tr>
            <th>Federated</th>
            <th>Upstream</th>
            <th>State</th>
            <th>Node</th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {links.map((link) => {
            const target = linkTarget(link);
            const upstreamName = link.upstream_exchange ?? link.upstream_queue;
            return (
              <tr key={`${link.node}/${link.id}`}>
                <td>
                  <span className="text-2">{target.kind}</span>{' '}
                  <span className="mono">{target.name}</span>
                  <div className="cell-secondary">Virtual host {link.vhost}</div>
                </td>
                <td>
                  <span className="mono">{link.upstream}</span>
                  <div className="cell-secondary">
                    {link.uri}
                    {upstreamName !== undefined && upstreamName !== target.name && (
                      <>, from {upstreamName}</>
                    )}
                  </div>
                </td>
                <td>
                  <span className="nowrap">
                    <StatusDot tone={linkTone(link)} pulse={link.status === 'starting'} />{' '}
                    {linkLabel(link)}
                  </span>
                  {link.error && <div className="cell-secondary text-err mono">{link.error}</div>}
                </td>
                <td className="mono text-2">{link.node}</td>
                <td className="r">
                  <button
                    className="btn btn--ghost btn--icon btn--sm"
                    title="Restart"
                    aria-label={`Restart the link of ${target.kind.toLowerCase()} ${target.name} to ${link.upstream}`}
                    disabled={readOnly}
                    onClick={() => onRestart(link)}
                  >
                    <RotateCcw />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
