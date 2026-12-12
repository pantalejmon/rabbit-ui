import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Eraser, Trash2, Unlink } from 'lucide-react';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { GuardedAction } from '@rabbit-ui/core/platform/access.dto';
import { isCollapsed } from '@rabbit-ui/core/topology/grouping.logic';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { TopologyEdge, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { requiresTypedConfirmation } from '@rabbit-ui/core/topology/object-validation.logic';
import { problemOf } from '@platform/api/http.util';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { PanelSection } from '../details/SidePanel';
import { topologyApi } from '../topology.api';
import type { ConfirmOptions } from '@platform/ui/confirm-dialog.dto';
import type { JSX } from 'react';

interface Action {
  /** What the server checks the user's role against. */
  guardedAs: GuardedAction;
  label: string;
  icon: ReactNode;
  /** Deleting removes the selection; purging keeps it. */
  removes: boolean;
  options: ConfirmOptions;
  /** `onlyIfUnused` is the "only if empty / unused" checkbox in the dialog. */
  run: (onlyIfUnused: boolean) => Promise<unknown>;
}

/** Quorum queues and streams reject if-empty / if-unused deletes. */
const supportsConditionalDelete = (node: TopologyNode) =>
  !(node.kind === 'queue' && (node.type === 'quorum' || node.type === 'stream'));

function nodeActions(
  connId: string,
  node: TopologyNode,
  typed: string | undefined,
  setOnlyIfUnused: (value: boolean) => void,
): Action[] {
  if (node.missing || node.remote || node.client || node.builtin || isCollapsed(node)) {
    return [];
  }
  const actions: Action[] = [];
  const conditional = supportsConditionalDelete(node);
  if (node.kind === 'queue') {
    actions.push({
      guardedAs: 'queue.purge',
      label: 'Purge',
      icon: <Eraser />,
      removes: false,
      options: {
        title: `Purge ${node.name}?`,
        body: (
          <p>
            All ready messages in the queue are deleted. Unacknowledged messages stay with their
            consumers. This cannot be undone.
          </p>
        ),
        confirmLabel: 'Purge messages',
        typeToConfirm: typed,
        danger: true,
      },
      run: () => topologyApi.purgeQueue(connId, node.vhost, node.name),
    });
  }
  actions.push({
    guardedAs: node.kind === 'queue' ? 'queue.delete' : 'exchange.delete',
    label: 'Delete',
    icon: <Trash2 />,
    removes: true,
    options: {
      title: `Delete ${node.kind} ${node.name}?`,
      body: (
        <>
          <p>
            {node.kind === 'queue'
              ? 'The queue and all its messages are deleted. Consumers are cancelled.'
              : 'The exchange and all its bindings are deleted. Publishers to it get channel errors.'}
          </p>
          {conditional ? (
            <label className="check">
              <input
                type="checkbox"
                defaultChecked
                onChange={(event) => setOnlyIfUnused(event.target.checked)}
              />
              {node.kind === 'queue'
                ? 'Only if the queue is empty'
                : 'Only if the exchange has no bindings'}
            </label>
          ) : (
            <p className="text-2">{node.type} queues do not support a conditional delete.</p>
          )}
        </>
      ),
      confirmLabel: `Delete ${node.kind}`,
      typeToConfirm: typed,
      danger: true,
    },
    run: (onlyIfUnused) =>
      node.kind === 'queue'
        ? topologyApi.deleteQueue(connId, node.vhost, node.name, conditional && onlyIfUnused)
        : topologyApi.deleteExchange(connId, node.vhost, node.name, onlyIfUnused),
  });
  return actions;
}

function bindingAction(
  connId: string,
  edge: TopologyEdge,
  byId: ReadonlyMap<string, TopologyNode>,
  typed: (name: string) => string | undefined,
): Action | undefined {
  const source = byId.get(edge.source);
  const target = byId.get(edge.target);
  const propertiesKey = edge.propertiesKey;
  if (
    edge.kind !== 'binding' ||
    edge.implicit ||
    propertiesKey === undefined ||
    !source ||
    !target ||
    target.kind === 'remote'
  ) {
    return undefined;
  }
  return {
    guardedAs: 'binding.delete',
    label: 'Delete binding',
    icon: <Unlink />,
    removes: true,
    options: {
      title: 'Delete this binding?',
      body: (
        <p>
          Messages from <b>{displayName(source)}</b>
          {edge.routingKey ? ` with key ${edge.routingKey}` : ''} no longer reach{' '}
          <b>{displayName(target)}</b>.
        </p>
      ),
      confirmLabel: 'Delete binding',
      typeToConfirm: typed(target.name),
      danger: true,
    },
    run: () =>
      topologyApi.deleteBinding(
        connId,
        {
          vhost: source.vhost,
          source: source.name,
          destinationType: target.kind === 'queue' ? 'queue' : 'exchange',
          destination: target.name,
        },
        propertiesKey,
      ),
  };
}

/** Destructive actions for the selected node or edge – those `allowed` lets the user do. */
export function DangerZone({
  connId,
  environment,
  node,
  edge,
  byId,
  managedBy,
  allowed,
  onDone,
}: {
  connId: string;
  environment: string | undefined;
  node?: TopologyNode | undefined;
  edge?: TopologyEdge | undefined;
  byId: ReadonlyMap<string, TopologyNode>;
  /** The Kubernetes resource declaring the object: deleting it is warned about. */
  managedBy?: ManagedObject | undefined;
  allowed: (action: GuardedAction) => boolean;
  /** Called after an action that removed the selected object. */
  onDone: () => void;
}): JSX.Element | null {
  const [action, setAction] = useState<Action | null>(null);
  const [onlyIfUnused, setOnlyIfUnused] = useState(true);
  const mutation = useMutation({
    mutationFn: ({ act, conditional }: { act: Action; conditional: boolean }) =>
      act.run(conditional),
    onSuccess: (_result, { act }) => {
      setAction(null);
      if (act.removes) {
        onDone();
      }
    },
  });
  const typed = (name: string) => (requiresTypedConfirmation(environment) ? name : undefined);
  const binding = edge && bindingAction(connId, edge, byId, typed);
  const actions = [
    ...(node ? nodeActions(connId, node, typed(node.name), setOnlyIfUnused) : []),
    ...(binding ? [binding] : []),
  ].filter((action) => allowed(action.guardedAs));
  if (actions.length === 0) {
    return null;
  }
  const problem = mutation.isError ? problemOf(mutation.error) : undefined;
  const brokerDetail =
    problem?.brokerReason && problem.brokerReason !== problem.message
      ? ` (${problem.brokerReason})`
      : '';

  return (
    <PanelSection
      title="Danger zone"
      meta={
        requiresTypedConfirmation(environment) ? (
          <span className="text-err">Production</span>
        ) : undefined
      }
    >
      <div className="badge-row">
        {actions.map((action) => (
          <button
            key={action.label}
            className="btn btn--sm btn--danger-outline"
            onClick={() => setAction(action)}
          >
            {action.icon} {action.label}
          </button>
        ))}
      </div>
      {action && (
        <ConfirmDialog
          // purging leaves what the resource declares; deleting does not
          options={{ ...action.options, managedBy: action.removes ? managedBy : undefined }}
          busy={mutation.isPending}
          error={problem ? `${problem.message}${brokerDetail}` : undefined}
          onCancel={() => {
            setAction(null);
            setOnlyIfUnused(true);
            mutation.reset();
          }}
          onConfirm={() => mutation.mutate({ act: action, conditional: onlyIfUnused })}
        />
      )}
    </PanelSection>
  );
}
