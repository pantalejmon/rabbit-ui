import type { PolicyMatchRow } from '@rabbit-ui/core/policies/policy-matches.dto';
import { StatusDot } from '@platform/ui/StatusDot';
import type { JSX } from 'react';

const PREVIEW_LIMIT = 50;

/** Objects the policy being edited would match, and where another policy wins. */
export function MatchPreview({
  matches,
  loading,
}: {
  matches: PolicyMatchRow[];
  loading: boolean;
}): JSX.Element {
  const applied = matches.filter((match) => match.applied).length;
  return (
    <section className="form-section">
      <h3 className="form-section__title">Matching objects</h3>
      <p className="field__hint">
        {applied} applied, {matches.length - applied} overridden by a policy with higher priority.
      </p>
      <ul className="match-list">
        {matches.slice(0, PREVIEW_LIMIT).map((match) => (
          <li key={match.nodeId}>
            <StatusDot
              tone={match.applied ? 'ok' : 'warn'}
              label={match.applied ? 'Applied' : 'Overridden'}
            />
            <span className="mono">{match.name}</span>
            <span className="text-3">{match.kind}</span>
            {match.overriddenBy && (
              <span className="match-list__note">Overridden by {match.overriddenBy}</span>
            )}
          </li>
        ))}
      </ul>
      {matches.length === 0 && (
        <p className="text-2">
          {loading ? 'Loading objects…' : 'Matches nothing in this virtual host yet.'}
        </p>
      )}
      {matches.length > PREVIEW_LIMIT && (
        <p className="text-2">and {matches.length - PREVIEW_LIMIT} more</p>
      )}
    </section>
  );
}
