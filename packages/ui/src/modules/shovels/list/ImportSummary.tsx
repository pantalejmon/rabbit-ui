import { Notice } from '@platform/ui/Notice';
import type { ImportOutcome } from './shovel-transfer';

export function ImportSummary({
  outcomes,
  onDismiss,
}: {
  outcomes: ImportOutcome[];
  onDismiss: () => void;
}) {
  const failed = outcomes.filter((o) => o.error);
  return (
    <Notice
      tone={failed.length ? 'warn' : 'ok'}
      title={`Imported ${outcomes.length - failed.length} of ${outcomes.length}`}
    >
      {failed.map((o) => (
        <p key={o.label}>
          <span className="mono">{o.label}</span>: {o.error}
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
