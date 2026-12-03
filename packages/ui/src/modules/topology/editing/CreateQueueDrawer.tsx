import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Arguments } from '@rabbit-ui/core/management/resources';
import type { TopologyNode } from '@rabbit-ui/core/topology/model';
import { validateQueue } from '@rabbit-ui/core/topology/object-validation';
import { coerceArg, QUEUE_ARGS, type QueueKind } from '@rabbit-ui/core/topology/queue-arguments';
import { problemText } from '@platform/api/http';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import { topologyApi } from '../topology.api';
import { EditIssues } from './EditIssues';
import { QueueArgumentField } from './QueueArgumentField';
import { RawArguments } from './RawArguments';
import { parseArguments, type ArgumentRow } from './raw-arguments';

const QUEUE_KINDS: readonly QueueKind[] = ['classic', 'quorum', 'stream'];

const KIND_LABEL: Record<QueueKind, string> = {
  classic: 'Classic',
  quorum: 'Quorum',
  stream: 'Stream',
};

const KIND_HINT: Record<QueueKind, string> = {
  quorum: 'Replicated and durable. The default choice for messages that matter.',
  stream: 'Append-only log: consumers read without removing messages and can replay by offset.',
  classic: 'Single-node queue. Fast, not replicated.',
};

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
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<QueueKind>(defaultKind);
  const [durable, setDurable] = useState(true);
  const [autoDelete, setAutoDelete] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [raw, setRaw] = useState<ArgumentRow[]>([]);
  const [bindTo, setBindTo] = useState('');
  const [bindKey, setBindKey] = useState('');

  const specs = useMemo(() => QUEUE_ARGS.filter((spec) => spec.appliesTo.includes(kind)), [kind]);
  const args = useMemo<Arguments>(() => {
    const a = parseArguments(raw);
    for (const spec of specs) {
      const value = values[spec.key];
      if (value !== undefined && value !== '' && !(spec.type === 'bool' && value === 'false')) {
        a[spec.key] = coerceArg(spec, value);
      }
    }
    return a;
  }, [raw, values, specs]);
  // only classic queues may be transient or auto-delete
  const draft = {
    name,
    type: kind,
    durable: kind === 'classic' ? durable : true,
    autoDelete: kind === 'classic' ? autoDelete : false,
    arguments: args,
  };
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
            disabled={issues.some((i) => i.severity === 'error') || create.isPending}
            onClick={() => create.mutate()}
          >
            Create queue
          </button>
        </>
      }
    >
      <section className="form-section">
        <Field label="Name">
          <input
            className="input input--mono"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            placeholder="orders.created"
          />
          <EditIssues issues={issues} field="name" />
        </Field>
        <Field label="Type" hint={KIND_HINT[kind]}>
          <div className="segmented" role="group" aria-label="Type">
            {QUEUE_KINDS.map((k) => (
              <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </Field>
        {kind === 'classic' && (
          <div className="check-row">
            <label className="check">
              <input
                type="checkbox"
                checked={durable}
                onChange={(e) => setDurable(e.target.checked)}
              />{' '}
              Durable
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={autoDelete}
                onChange={(e) => setAutoDelete(e.target.checked)}
              />{' '}
              Auto-delete
            </label>
          </div>
        )}
        <EditIssues issues={issues} field="durable" />
        <EditIssues issues={issues} field="autoDelete" />
      </section>

      <section className="form-section">
        <h3 className="form-section__title">{KIND_LABEL[kind]} queue arguments</h3>
        <div className="form-grid">
          {specs.map((spec) => (
            <QueueArgumentField
              key={spec.key}
              spec={spec}
              value={values[spec.key] ?? ''}
              onChange={(value) => setValues({ ...values, [spec.key]: value })}
              exchanges={exchanges}
              issues={issues}
            />
          ))}
        </div>
        <h3 className="form-section__title">Other arguments</h3>
        <RawArguments rows={raw} onChange={setRaw} />
      </section>

      <section className="form-section">
        <h3 className="form-section__title">Bind right away</h3>
        <div className="form-grid">
          <Field label="Exchange" optional>
            <select
              className="input input--mono"
              value={bindTo}
              onChange={(e) => setBindTo(e.target.value)}
            >
              <option value="">Do not bind</option>
              {exchanges
                .filter((x) => x.name && !x.missing && !x.builtin)
                .map((x) => (
                  <option key={x.id} value={x.name}>
                    {x.name} ({x.type})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Routing key">
            <input
              className="input input--mono"
              value={bindKey}
              onChange={(e) => setBindKey(e.target.value)}
              disabled={!bindTo}
              placeholder="order.#"
            />
          </Field>
        </div>
        {issues
          .filter((i) => i.severity === 'info')
          .map((i) => (
            <p key={i.message} className="field__hint">
              {i.message}
            </p>
          ))}
      </section>
    </Drawer>
  );
}
