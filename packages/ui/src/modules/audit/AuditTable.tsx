import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AuditEntry } from '@rabbit-ui/core/platform/audit-contract.dto';
import { fmtDateTime, fmtInt } from '@platform/format/format.util';
import { Badge } from '@platform/ui/Badge';
import type { JSX } from 'react';

const keyOf = (entry: AuditEntry, index: number) => `${entry.at}-${index}`;

/** The object an entry names: vhost and name, or whatever identifies it. */
function targetText(entry: AuditEntry): string {
  const { vhost: _vhost, ...rest } = entry.target;
  const name = rest.name ?? rest.queue ?? rest.destination ?? rest.exchange;
  return typeof name === 'string' ? name : JSON.stringify(rest);
}

const hasDetail = (entry: AuditEntry) =>
  entry.before !== undefined || entry.after !== undefined || entry.error !== undefined;

const COLUMNS = 7;

export function AuditTable({ entries }: { entries: AuditEntry[] }): JSX.Element {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="table-wrap">
      <table className="table audit-table">
        <thead>
          <tr>
            <th>
              <span className="sr-only">Details</span>
            </th>
            <th>Time</th>
            <th>User</th>
            <th>Connection</th>
            <th>Action</th>
            <th>Object</th>
            <th>Result</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, index) => {
            const key = keyOf(entry, index);
            const expanded = open === key;
            return (
              <Fragment key={key}>
                <tr>
                  <td className="audit-table__toggle">
                    {hasDetail(entry) && (
                      <button
                        className="btn btn--ghost btn--icon btn--sm"
                        aria-expanded={expanded}
                        aria-label={expanded ? 'Hide details' : 'Show details'}
                        onClick={() => setOpen(expanded ? null : key)}
                      >
                        {expanded ? <ChevronDown /> : <ChevronRight />}
                      </button>
                    )}
                  </td>
                  <td className="nowrap">{fmtDateTime(entry.at)}</td>
                  <td>{entry.user}</td>
                  <td>{entry.connection}</td>
                  <td className="mono">{entry.action}</td>
                  <td>
                    {entry.vhost !== undefined && <span className="text-2">{entry.vhost} · </span>}
                    <span className="mono">{targetText(entry)}</span>
                  </td>
                  <td className="nowrap">
                    {entry.ok ? <Badge tone="ok">Done</Badge> : <Badge tone="err">Failed</Badge>}{' '}
                    <span className="text-2">{fmtInt(entry.ms)} ms</span>
                  </td>
                </tr>
                {expanded && (
                  <tr className="audit-table__detail">
                    <td colSpan={COLUMNS}>
                      <AuditDetail entry={entry} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AuditDetail({ entry }: { entry: AuditEntry }) {
  return (
    <div className="audit-detail">
      {entry.error !== undefined && <p className="field__error">{entry.error}</p>}
      {(entry.before !== undefined || entry.after !== undefined) && (
        <div className="audit-detail__change">
          <Snapshot label="Before" value={entry.before} />
          <Snapshot label="After" value={entry.after} />
        </div>
      )}
    </div>
  );
}

function Snapshot({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <div className="audit-detail__label">{label}</div>
      <pre className="code-block">
        {value === undefined ? '(nothing)' : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}
