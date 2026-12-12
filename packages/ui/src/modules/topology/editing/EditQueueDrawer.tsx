import { fmtInt } from '@platform/format/format.util';
import { canonical } from '@rabbit-ui/core/definitions/diff.logic';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { Topology, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import {
  requiresTypedConfirmation,
  validateQueue,
} from '@rabbit-ui/core/topology/object-validation.logic';
import {
  graphBindings,
  queueRecreatePlan,
  RECREATE_TEMP_MARK,
  referencesTo,
} from '@rabbit-ui/core/topology/recreate.logic';
import { useState } from 'react';
import type { StatsStore } from '../live/stats.store';
import { useNodeStats } from '../live/useNodeStats';
import { topologyApi } from '../topology.api';
import { EditObjectDrawer } from './EditObjectDrawer';
import { QueueFormFields } from './QueueFormFields';
import type { EditWarning } from './edit-object-drawer.dto';
import { queueDraftOf, queueFormOf } from './queue-form.logic';
import type { JSX } from 'react';

/** Why a queue with these numbers cannot be edited now, if it cannot. */
function consumersBlock(consumers: number): string | undefined {
  return consumers > 0
    ? `Stop its ${fmtInt(consumers)} consumers first: a consumer keeps the messages it has not acknowledged, and they would be lost with the queue.`
    : undefined;
}

function queueWarnings(
  node: TopologyNode,
  newName: string,
  messages: number,
  references: ReturnType<typeof referencesTo>,
): EditWarning[] {
  const warnings: EditWarning[] = [];
  if (newName === node.name) {
    warnings.push({
      title: 'Messages published straight to the queue name may be lost for a moment',
      body: 'Between deleting the queue and declaring it again, the default exchange has nowhere to route them. Messages through bindings are not affected.',
    });
    warnings.push({
      title: 'Applications that declare this queue must use the new settings',
      body: 'Declaring it with the old ones fails with PRECONDITION_FAILED once it has changed.',
    });
  } else {
    const named = references.map((reference) => `${reference.kind} ${reference.name}`).join(', ');
    warnings.push({
      title: `Everything that uses the name ${node.name} keeps using it`,
      body: `Producers, consumers and policies matching by name are not changed${named ? `, nor are ${named}` : ''}.`,
    });
  }
  if (messages > 0) {
    warnings.push({
      title: `${fmtInt(messages)} messages are moved to the new queue`,
      body: 'Over AMQP when the connection has an AMQP URL, else by a shovel. Messages that arrive meanwhile are moved too.',
    });
  }
  return warnings;
}

export function EditQueueDrawer({
  connId,
  node,
  topology,
  store,
  environment,
  managedBy,
  onClose,
}: {
  connId: string;
  node: TopologyNode;
  topology: Topology;
  store: StatsStore;
  environment: string | undefined;
  managedBy: ManagedObject | undefined;
  onClose: () => void;
}): JSX.Element {
  const [form, setForm] = useState(() => queueFormOf(node));
  const stats = useNodeStats(store, node.id);
  const draft = queueDraftOf(form);
  const issues = validateQueue(draft);
  const unchanged = canonical(draft) === canonical(queueDraftOf(queueFormOf(node)));
  const { incoming } = graphBindings(topology, node);
  const steps = queueRecreatePlan(
    node.name,
    draft.name,
    incoming,
    `${node.name}${RECREATE_TEMP_MARK}…`,
  );
  const exchanges = topology.nodes.filter((node) => node.kind === 'exchange');
  const blocked = unchanged
    ? 'Nothing has changed yet.'
    : issues.some((issue) => issue.severity === 'error')
      ? 'Fix the form first.'
      : consumersBlock(stats?.consumers ?? 0);
  const { name, ...queueDraft } = draft;

  return (
    <EditObjectDrawer
      connId={connId}
      title="Edit queue"
      subtitle={`${node.name}, virtual host ${node.vhost}`}
      steps={steps}
      warnings={queueWarnings(node, name, stats?.messages ?? 0, referencesTo(topology, node))}
      blocked={blocked}
      confirm={{
        title: `Declare queue ${node.name} again?`,
        body: <p>The steps listed in the form run one after the other; progress is shown here.</p>,
        confirmLabel: 'Save changes',
        typeToConfirm: requiresTypedConfirmation(environment) ? node.name : undefined,
        danger: true,
        managedBy,
      }}
      start={() =>
        topologyApi.editQueue(connId, node.vhost, node.name, { name, draft: queueDraft })
      }
      onClose={onClose}
    >
      <QueueFormFields state={form} onChange={setForm} exchanges={exchanges} issues={issues} />
    </EditObjectDrawer>
  );
}
