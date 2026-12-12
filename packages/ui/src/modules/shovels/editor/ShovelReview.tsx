import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Plug } from 'lucide-react';
import type { ShovelCheckRequest, ShovelCheckResult } from '@rabbit-ui/core/shovels/contract.dto';
import type { FormIssue } from '@rabbit-ui/core/platform/form-issue.dto';
import { problemOf } from '@platform/api/http.util';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { StatusDot } from '@platform/ui/StatusDot';
import type { Tone } from '@platform/ui/tone.dto';
import { shovelsApi } from '../shovels.api';
import type { JSX } from 'react';

const SEVERITY_TONE: Record<FormIssue['severity'], Tone> = {
  error: 'err',
  warning: 'warn',
  info: 'info',
};
const STEP_TONE: Record<ShovelCheckResult['steps'][number]['status'], Tone> = {
  ok: 'ok',
  fail: 'err',
  warn: 'warn',
  skip: 'off',
};

/** Validation of the form – everything except URI problems, which show under the field. */
export function ShovelReview({ issues }: { issues: readonly FormIssue[] }): JSX.Element {
  const errors = issues.filter((issue) => issue.severity === 'error');
  const advice = issues.filter(
    (issue) => issue.severity !== 'error' && !issue.field.includes('.uris.'),
  );
  const shown = [...errors, ...advice];
  return (
    <section className="side-section">
      <header className="side-section__header">
        <h3>Review</h3>
        <span className={errors.length ? 'text-err small' : 'text-2 small'}>
          {errors.length ? `${errors.length} ${errors.length === 1 ? 'error' : 'errors'}` : 'Valid'}
        </span>
      </header>
      {shown.length === 0 && <p className="text-2 small">No problems found.</p>}
      <ul className="check-list">
        {shown.map((issue, index) => (
          <li key={index}>
            <StatusDot tone={SEVERITY_TONE[issue.severity]} />
            <span>{issue.message}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Connects to both ends from the rabbit-ui server and looks for the queue or exchange. */
export function ConnectivityCheck({
  connId,
  request,
  runOnOpen = false,
}: {
  connId: string;
  request: ShovelCheckRequest;
  /** Check once when the editor opens – for a shovel that failed; it only reads. */
  runOnOpen?: boolean;
}): JSX.Element {
  const check = useMutation({ mutationFn: () => shovelsApi.check(connId, request) });
  const { mutate } = check;
  const started = useRef(false);
  useEffect(() => {
    if (runOnOpen && !started.current) {
      started.current = true;
      mutate();
    }
  }, [runOnOpen, mutate]);
  return (
    <section className="side-section">
      <header className="side-section__header">
        <h3>Connectivity</h3>
        <button className="btn btn--sm" onClick={() => check.mutate()} disabled={check.isPending}>
          <Plug className={check.isPending ? 'spin' : undefined} />{' '}
          {check.isPending ? 'Checking…' : 'Check'}
        </button>
      </header>
      {check.isIdle && (
        <p className="text-2 small">
          Connects to both ends and looks for the queue or exchange. Nothing is created.
        </p>
      )}
      {check.isError && <ProblemNotice problem={problemOf(check.error)} />}
      {check.data && (
        <>
          <ul className="check-list">
            {check.data.steps.map((step, index) => (
              <li key={index}>
                <StatusDot tone={STEP_TONE[step.status]} />
                <span>
                  <span className="text-2">
                    {step.endpoint === 'source' ? 'Source: ' : 'Destination: '}
                  </span>
                  {step.message}
                  {step.hint && <span className="check-list__hint">{step.hint}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="field__hint">{check.data.note}</p>
        </>
      )}
    </section>
  );
}
