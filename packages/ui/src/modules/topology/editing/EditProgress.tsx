import { useQuery } from '@tanstack/react-query';
import { Circle, CircleCheck, CircleX, LoaderCircle } from 'lucide-react';
import type { RecreateJob, StepState } from '@rabbit-ui/core/topology/recreate.dto';
import { problemOf } from '@platform/api/http.util';
import { fmtInt } from '@platform/format/format.util';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { topologyApi } from '../topology.api';
import type { JSX } from 'react';

const POLL_MS = 1000;

const STEP_ICON: Record<StepState, typeof Circle> = {
  pending: Circle,
  running: LoaderCircle,
  done: CircleCheck,
  failed: CircleX,
};

const STEP_STATE_TEXT: Record<StepState, string> = {
  pending: 'Not started',
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
};

/** The steps of a running or finished edit, read from the server once a second until it ends. */
export function EditProgress({
  connId,
  started,
}: {
  connId: string;
  started: RecreateJob;
}): JSX.Element {
  const job = useQuery({
    queryKey: ['topology-edit', connId, started.id],
    queryFn: () => topologyApi.editJob(connId, started.id),
    initialData: started,
    refetchInterval: (query) => (query.state.data?.status === 'running' ? POLL_MS : false),
  });
  const current = job.data;
  return (
    <section className="form-section">
      <ol className="edit-steps">
        {current.steps.map((step, index) => {
          const Icon = STEP_ICON[step.state];
          return (
            <li key={index} className="edit-steps__step" data-state={step.state}>
              <Icon
                size={16}
                className={step.state === 'running' ? 'spin' : undefined}
                aria-label={STEP_STATE_TEXT[step.state]}
              />
              <span>{step.label}</span>
            </li>
          );
        })}
      </ol>
      {current.moved > 0 && (
        <p className="text-2">{fmtInt(current.moved)} messages moved so far.</p>
      )}
      {current.status === 'done' && (
        <p className="text-ok">
          The {current.object} {current.newName} has its new settings.
        </p>
      )}
      {current.error && <p className="field__error">{current.error}</p>}
      {job.isError && (
        <ProblemNotice title="Cannot read the progress" problem={problemOf(job.error)} />
      )}
    </section>
  );
}
