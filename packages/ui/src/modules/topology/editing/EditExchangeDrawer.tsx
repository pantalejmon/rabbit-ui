import { useState } from 'react';
import { canonical } from '@rabbit-ui/core/definitions/diff.logic';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { Topology, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import {
  requiresTypedConfirmation,
  validateExchange,
} from '@rabbit-ui/core/topology/object-validation.logic';
import {
  exchangeRecreatePlan,
  graphBindings,
  referencesTo,
} from '@rabbit-ui/core/topology/recreate.logic';
import { topologyApi } from '../topology.api';
import { EditObjectDrawer } from './EditObjectDrawer';
import { ExchangeFormFields } from './ExchangeFormFields';
import { exchangeArgumentsOf, exchangeFormOf } from './exchange-form.logic';
import type { EditWarning } from './edit-object-drawer.dto';
import type { ExchangeFormState } from './exchange-form.dto';
import type { JSX } from 'react';

const draftOf = (form: ExchangeFormState) => ({
  type: form.type,
  durable: form.durable,
  autoDelete: form.autoDelete,
  internal: form.internal,
  arguments: exchangeArgumentsOf(form),
});

function exchangeWarnings(
  node: TopologyNode,
  newName: string,
  references: ReturnType<typeof referencesTo>,
): EditWarning[] {
  if (newName === node.name) {
    return [
      {
        title: 'Publishing to the exchange fails for a moment',
        body: 'Between deleting and declaring it again the exchange does not exist: a publisher gets a channel error (404) and messages routed to it from other exchanges are dropped.',
      },
      {
        title: 'Applications that declare this exchange must use the new settings',
        body: 'Declaring it with the old ones fails with PRECONDITION_FAILED once it has changed.',
      },
    ];
  }
  const named = references.map((reference) => `${reference.kind} ${reference.name}`).join(', ');
  return [
    {
      title: `Everything that uses the name ${node.name} keeps using it`,
      body: `Publishers are not changed${named ? `, nor are the settings of ${named}` : ''}; once the old exchange is gone, what still names it fails or drops messages.`,
    },
  ];
}

export function EditExchangeDrawer({
  connId,
  node,
  topology,
  exchangeTypes,
  environment,
  managedBy,
  onClose,
}: {
  connId: string;
  node: TopologyNode;
  topology: Topology;
  exchangeTypes: string[];
  environment: string | undefined;
  managedBy: ManagedObject | undefined;
  onClose: () => void;
}): JSX.Element {
  const [form, setForm] = useState(() => exchangeFormOf(node));
  const draft = draftOf(form);
  const issues = validateExchange({ name: form.name, ...draft });
  const unchanged =
    form.name === node.name && canonical(draft) === canonical(draftOf(exchangeFormOf(node)));
  const { incoming, outgoing } = graphBindings(topology, node);
  const steps = exchangeRecreatePlan(node.name, form.name, outgoing, incoming);
  const exchanges = topology.nodes.filter((node) => node.kind === 'exchange');
  const blocked = unchanged
    ? 'Nothing has changed yet.'
    : issues.some((issue) => issue.severity === 'error')
      ? 'Fix the form first.'
      : undefined;

  return (
    <EditObjectDrawer
      connId={connId}
      title="Edit exchange"
      subtitle={`${node.name}, virtual host ${node.vhost}`}
      steps={steps}
      warnings={exchangeWarnings(node, form.name, referencesTo(topology, node))}
      blocked={blocked}
      confirm={{
        title: `Declare exchange ${node.name} again?`,
        body: <p>The steps listed in the form run one after the other; progress is shown here.</p>,
        confirmLabel: 'Save changes',
        typeToConfirm: requiresTypedConfirmation(environment) ? node.name : undefined,
        danger: true,
        managedBy,
      }}
      start={() =>
        topologyApi.editExchange(connId, node.vhost, node.name, { name: form.name, draft })
      }
      onClose={onClose}
    >
      <ExchangeFormFields
        state={form}
        onChange={setForm}
        exchangeTypes={exchangeTypes}
        exchanges={exchanges}
        issues={issues}
      />
    </EditObjectDrawer>
  );
}
