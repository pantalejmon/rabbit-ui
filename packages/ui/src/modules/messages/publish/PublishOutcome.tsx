import type { PublishResult } from '@rabbit-ui/core/messages/contract';
import { Notice } from '@platform/ui/Notice';

const LISTED_POSITIONS = 10;

/** What happened to the last batch: routed, dropped, or stopped halfway. */
export function PublishOutcome({ result }: { result: PublishResult }) {
  const unrouted = result.unrouted.length;
  const positions = result.unrouted
    .slice(0, LISTED_POSITIONS)
    .map((i) => i + 1)
    .join(', ');
  return (
    <div className="publish-outcome">
      {result.failed && (
        <Notice tone="err" title={`Stopped at message ${result.failed.index + 1}`}>
          <p>
            {result.published} published before the error: {result.failed.problem.message}
          </p>
        </Notice>
      )}
      {unrouted > 0 ? (
        <Notice tone="warn" title={`${unrouted} of ${result.published} not routed`}>
          <p>
            No queue received {unrouted === 1 ? 'message' : 'messages'} {positions}
            {unrouted > LISTED_POSITIONS ? ', …' : ''}. The broker dropped{' '}
            {unrouted === 1 ? 'it' : 'them'} (routed: false).
          </p>
        </Notice>
      ) : (
        result.published > 0 && (
          <Notice
            tone="ok"
            title={`Published ${result.published} ${result.published === 1 ? 'message' : 'messages'}`}
          >
            <p>Every message reached at least one queue.</p>
          </Notice>
        )
      )}
    </div>
  );
}
