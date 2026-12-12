import { problemText } from '@platform/api/http.util';
import type { ConfirmOptions } from '@platform/ui/confirm-dialog.dto';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Drawer } from '@platform/ui/Drawer';
import { Notice } from '@platform/ui/Notice';
import type { RecreateJob, RecreateStep } from '@rabbit-ui/core/topology/recreate.dto';
import { stepLabel } from '@rabbit-ui/core/topology/recreate.logic';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { EditWarning } from './edit-object-drawer.dto';
import { EditProgress } from './EditProgress';
import type { JSX } from 'react';

/**
 * Editing a queue or exchange (docs/editing.md#editing-queues-and-exchanges): the form, what
 * the edit will do, a confirmation, then its progress. The form is the children.
 */
export function EditObjectDrawer({
  connId,
  title,
  subtitle,
  steps,
  warnings,
  blocked,
  confirm,
  start,
  onClose,
  children,
}: {
  connId: string;
  title: string;
  subtitle: string;
  /** The plan as the graph shows it; the server makes its own from the broker's state. */
  steps: readonly RecreateStep[];
  /** What the user must know before saving. */
  warnings: readonly EditWarning[];
  /** Why saving is not possible (nothing changed, invalid form, consumers), if it is not. */
  blocked: string | undefined;
  confirm: ConfirmOptions;
  start: () => Promise<RecreateJob>;
  onClose: () => void;
  children: ReactNode;
}): JSX.Element {
  const [confirming, setConfirming] = useState(false);
  const [job, setJob] = useState<RecreateJob | null>(null);
  const run = useMutation({
    mutationFn: start,
    onSuccess: (started) => {
      setConfirming(false);
      setJob(started);
    },
  });

  if (job) {
    return (
      <Drawer
        title={title}
        subtitle={subtitle}
        onClose={onClose}
        footer={
          <>
            <span style={{ flex: 1 }} />
            <button className="btn" onClick={onClose}>
              Close
            </button>
          </>
        }
      >
        <EditProgress connId={connId} started={job} />
      </Drawer>
    );
  }
  // The dialog sits outside the drawer, above it; while it is open, Escape closes only the dialog.
  const ignore = () => undefined;
  return (
    <>
      <Drawer
        title={title}
        subtitle={subtitle}
        onClose={confirming ? ignore : onClose}
        footer={
          <>
            {blocked && <span className="field__hint">{blocked}</span>}
            <span style={{ flex: 1 }} />
            <button className="btn btn--ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn btn--primary"
              disabled={blocked !== undefined}
              onClick={() => setConfirming(true)}
            >
              Save changes
            </button>
          </>
        }
      >
        {children}
        <section className="form-section">
          <h3 className="form-section__title">What saving does</h3>
          <p className="text-2">
            RabbitMQ cannot change these settings of an existing object, so it is declared again:
          </p>
          <ol className="edit-steps">
            {steps.map((step, index) => (
              <li key={index} className="edit-steps__step">
                <span className="num text-3">{index + 1}.</span>
                <span>{stepLabel(step)}</span>
              </li>
            ))}
          </ol>
          {warnings.map((warning) => (
            <Notice key={warning.title} tone="warn" title={warning.title}>
              {warning.body}
            </Notice>
          ))}
        </section>
      </Drawer>
      {confirming && (
        <ConfirmDialog
          options={confirm}
          busy={run.isPending}
          error={run.isError ? problemText(run.error) : undefined}
          onConfirm={() => run.mutate()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
