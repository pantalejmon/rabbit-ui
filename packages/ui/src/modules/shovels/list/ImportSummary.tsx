import { Notice } from '@platform/ui/Notice';
import type { ImportOutcome } from './shovel-transfer.dto';
import type { JSX } from 'react';

export function ImportSummary({
  outcomes,
  onDismiss,
}: {
  outcomes: ImportOutcome[];
  onDismiss: () => void;
}): JSX.Element {
  const failed = outcomes.filter((outcome) => outcome.error);
  return (
    <Notice
      tone={failed.length ? 'warn' : 'ok'}
      title={`Imported ${outcomes.length - failed.length} of ${outcomes.length}`}
    >
      {failed.map((importOutcome) => (
        <p key={importOutcome.label}>
          <span className="mono">{importOutcome.label}</span>: {importOutcome.error}
        </p>
      ))}
      <p>
        Exports hold *** instead of passwords; they are restored from saved connections with the
        same host and user.
      </p>
      <button className="btn btn--ghost btn--sm" onClick={onDismiss}>
        Dismiss
      </button>
    </Notice>
  );
}
