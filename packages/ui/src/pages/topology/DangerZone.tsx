import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Eraser, Trash2, Unlink } from 'lucide-react';
import {
  displayName,
  requiresTypedConfirmation,
  type TopologyEdge,
  type TopologyNode,
} from '@rabbit-ui/core';
import { api, problemOf } from '../../lib/api';
import { ConfirmDialog, type ConfirmOptions } from '../../components/Confirm';

interface Action {
  /** Deleting removes the selection; purging keeps it. */
  removes: boolean;
  options: ConfirmOptions;
  /** `onlyIfUnused`: the "only if empty / unused" checkbox in the dialog. */
  run: (onlyIfUnused: boolean) => Promise<unknown>;
}

/** Destructive actions for the selected node or edge. Hidden when writes are not allowed. */
export function DangerZone({
  connId,
  environment,
  node,
  edge,
  byId,
  onDone,
}: {
  connId: string;
  environment: string | undefined;
  node?: TopologyNode | undefined;
  edge?: TopologyEdge | undefined;
  byId: Map<string, TopologyNode>;
  /** Called after an action that removed the selected object. */
  onDone: () => void;
}) {
  const [action, setAction] = useState<Action | null>(null);
  const [onlyIfUnused, setOnlyIfUnused] = useState(true);
  const mutation = useMutation({
    mutationFn: ({ a, cond }: { a: Action; cond: boolean }) => a.run(cond),
    onSuccess: (_r, { a }) => {
      setAction(null);
      if (a.removes) onDone();
    },
  });
  const typed = (name: string) => (requiresTypedConfirmation(environment) ? name : undefined);
  const buttons: Array<{ label: string; icon: React.ReactNode; action: Action }> = [];

  // Quorum queues and streams reject if-empty / if-unused deletes.
  const conditional = !(
    node?.kind === 'queue' &&
    (node.type === 'quorum' || node.type === 'stream')
  );
  if (node && !node.missing && !node.remote && !node.builtin && !('group' in node)) {
    if (node.kind === 'queue') {
      buttons.push({
        label: 'Purge',
        icon: <Eraser size={12} />,
        action: {
          removes: false,
          options: {
            title: `Purge "${node.name}"?`,
            body: (
              <span>
                All ready messages in the queue are deleted. Unacknowledged messages stay with their
                consumers. This cannot be undone.
              </span>
            ),
            confirmLabel: 'Purge messages',
            typeToConfirm: typed(node.name),
            danger: true,
          },
          run: () => api.purgeQueue(connId, node.vhost, node.name),
        },
      });
    }
    buttons.push({
      label: 'Delete',
      icon: <Trash2 size={12} />,
      action: {
        removes: true,
        options: {
          title: `Delete ${node.kind} "${node.name}"?`,
          body: (
            <>
              <span>
                {node.kind === 'queue'
                  ? 'The queue and all its messages are deleted. Consumers are cancelled.'
                  : 'The exchange and all its bindings are deleted. Publishers to it will get channel errors.'}
              </span>
              {conditional ? (
                <label className="check">
                  <input
                    type="checkbox"
                    defaultChecked
                    onChange={(e) => setOnlyIfUnused(e.target.checked)}
                  />
                  {node.kind === 'queue'
                    ? 'Only if the queue is empty'
                    : 'Only if the exchange has no bindings'}
                </label>
              ) : (
                <span className="faint">
                  {node.type} queues do not support conditional delete (if-empty).
                </span>
              )}
            </>
          ),
          confirmLabel: `Delete ${node.kind}`,
          typeToConfirm: typed(node.name),
          danger: true,
        },
        run: (cond) =>
          node.kind === 'queue'
            ? api.deleteQueue(connId, node.vhost, node.name, conditional && cond)
            : api.deleteExchange(connId, node.vhost, node.name, cond),
      },
    });
  }

  if (edge && edge.kind === 'binding' && !edge.implicit && edge.propertiesKey !== undefined) {
    const s = byId.get(edge.source);
    const t = byId.get(edge.target);
    if (s && t && t.kind !== 'remote') {
      buttons.push({
        label: 'Delete binding',
        icon: <Unlink size={12} />,
        action: {
          removes: true,
          options: {
            title: 'Delete this binding?',
            body: (
              <span>
                Messages from <b>{displayName(s)}</b>
                {edge.routingKey ? ` with key "${edge.routingKey}"` : ''} will no longer reach{' '}
                <b>{displayName(t)}</b>.
              </span>
            ),
            confirmLabel: 'Delete binding',
            typeToConfirm: typed(t.name),
            danger: true,
          },
          run: () =>
            api.deleteBinding(connId, {
              vhost: s.vhost,
              source: s.name,
              destinationType: t.kind === 'queue' ? 'queue' : 'exchange',
              destination: t.name,
              propertiesKey: edge.propertiesKey!,
            }),
        },
      });
    }
  }

  if (!buttons.length) return null;
  const err = mutation.isError ? problemOf(mutation.error) : undefined;
  return (
    <section className="topo__section danger-zone">
      <div className="label">
        <span>Danger zone</span>
        {environment === 'prod' && <span style={{ color: 'var(--err)' }}>production</span>}
      </div>
      <div className="chips">
        {buttons.map((b) => (
          <button
            key={b.label}
            className="btn btn--sm btn--danger"
            onClick={() => setAction(b.action)}
          >
            {b.icon} {b.label}
          </button>
        ))}
      </div>
      {action && (
        <ConfirmDialog
          options={action.options}
          busy={mutation.isPending}
          error={
            err
              ? `${err.message}${err.brokerReason && err.brokerReason !== err.message ? ` (${err.brokerReason})` : ''}`
              : undefined
          }
          onCancel={() => {
            setAction(null);
            setOnlyIfUnused(true);
            mutation.reset();
          }}
          onConfirm={() => mutation.mutate({ a: action, cond: onlyIfUnused })}
        />
      )}
    </section>
  );
}
