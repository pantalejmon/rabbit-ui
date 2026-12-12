import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { validateQueue } from '@rabbit-ui/core/topology/object-validation.logic';
import type { QueueKind } from '@rabbit-ui/core/topology/queue-arguments.dto';
import { problemText } from '@platform/api/http.util';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import { topologyApi } from '../topology.api';
import { QueueFormFields } from './QueueFormFields';
import { emptyQueueForm, queueDraftOf } from './queue-form.logic';
import type { JSX } from 'react';

export function CreateQueueDrawer({
  connId,
  vhost,
  defaultKind,
  exchanges,
  onClose,
  onCreated,
}: {
  connId: string;
  vhost: string;
  defaultKind: QueueKind;
  exchanges: TopologyNode[];
  onClose: () => void;
  onCreated: (name: string) => void;
}): JSX.Element {
  const [form, setForm] = useState(() => emptyQueueForm(defaultKind));
  const [bindTo, setBindTo] = useState('');
  const [bindKey, setBindKey] = useState('');
  const draft = queueDraftOf(form);
  const { name } = draft;
  const issues = validateQueue(draft);

  const create = useMutation({
    mutationFn: async () => {
      await topologyApi.createQueue(connId, vhost, name, draft);
      if (bindTo) {
        await topologyApi.createBinding(
          connId,
          { vhost, source: bindTo, destinationType: 'queue', destination: name },
          bindKey,
          {},
        );
      }
    },
    onSuccess: () => onCreated(name),
  });

  return (
    <Drawer
      title="New queue"
      subtitle={`Virtual host ${vhost}`}
      onClose={onClose}
      footer={
        <>
          {create.isError && <span className="field__error">{problemText(create.error)}</span>}
          <span style={{ flex: 1 }} />
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            disabled={issues.some((issue) => issue.severity === 'error') || create.isPending}
            onClick={() => create.mutate()}
          >
            Create queue
          </button>
        </>
      }
    >
      <QueueFormFields state={form} onChange={setForm} exchanges={exchanges} issues={issues} />

      <section className="form-section">
        <h3 className="form-section__title">Bind right away</h3>
        <div className="form-grid">
          <Field label="Exchange" optional>
            <select
              className="input input--mono"
              value={bindTo}
              onChange={(event) => setBindTo(event.target.value)}
            >
              <option value="">Do not bind</option>
              {exchanges
                .filter((exchange) => exchange.name && !exchange.missing && !exchange.builtin)
                .map((exchange) => (
                  <option key={exchange.id} value={exchange.name}>
                    {exchange.name} ({exchange.type})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Routing key">
            <input
              className="input input--mono"
              value={bindKey}
              onChange={(event) => setBindKey(event.target.value)}
              disabled={!bindTo}
              placeholder="order.#"
            />
          </Field>
        </div>
        {issues
          .filter((issue) => issue.severity === 'info')
          .map((issue) => (
            <p key={issue.message} className="field__hint">
              {issue.message}
            </p>
          ))}
      </section>
    </Drawer>
  );
}
