import type { ShovelRow } from '@rabbit-ui/core/shovels/list.dto';
import { explainShovelReason, failedEndpoint } from '@rabbit-ui/core/shovels/reasons.logic';
import { fmtInt } from '@platform/format/format.util';
import { Notice } from '@platform/ui/Notice';
import { Stat } from '@platform/ui/Stat';
import type { JSX } from 'react';

const count = (value: number | undefined) => (value === undefined ? '—' : fmtInt(value));

/** Live figures of a shovel and, when it stopped, what the reason means. */
export function ShovelStatus({ row }: { row: ShovelRow }): JSX.Element {
  const status = row.status;
  const explanation = row.state === 'terminated' ? explainShovelReason(status?.reason) : undefined;
  const endpoint = failedEndpoint(row.definition, explanation?.side);
  return (
    <>
      {status && (
        <div className="stats stats--compact">
          <Stat label="Forwarded" value={count(status.forwarded)} />
          <Stat label="Pending" value={count(status.pending)} />
          <Stat
            label="Remaining"
            value={status.remaining === 'unlimited' ? 'Unlimited' : count(status.remaining)}
          />
          <Stat label="Node" value={<span className="mono small">{status.node ?? '—'}</span>} />
        </div>
      )}
      {explanation && (
        <Notice
          tone="err"
          title={endpoint ? `${explanation.title} – ${endpoint}` : explanation.title}
        >
          <ul className="hint-list">
            {explanation.hints.map((hint) => (
              <li key={hint}>{hint}</li>
            ))}
          </ul>
          {explanation.suggestCheck && (
            <p>
              The connectivity check next to this form tests both ends from the rabbit-ui server.
            </p>
          )}
          <code className="notice__code">{status?.reason}</code>
        </Notice>
      )}
      {row.type === 'static' && (
        <Notice tone="info" title="Static shovel">
          Defined in the broker configuration file and can only be changed there.
        </Notice>
      )}
      {row.type === 'dynamic' && !row.definition && (
        <Notice tone="warn" title="The definition cannot be read">
          Reading shovel definitions needs the policymaker tag.
        </Notice>
      )}
    </>
  );
}
