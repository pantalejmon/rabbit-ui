import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Arguments } from '@rabbit-ui/core/management/resources';
import type { TopologyNode } from '@rabbit-ui/core/topology/model';
import { validateExchange } from '@rabbit-ui/core/topology/object-validation';
import { problemText } from '@platform/api/http';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import { topologyApi } from '../topology.api';
import { EditIssues } from './EditIssues';
import { RawArguments } from './RawArguments';
import { parseArguments, type ArgumentRow } from './raw-arguments';

const CORE_TYPES = ['direct', 'fanout', 'topic', 'headers'];
/** Exchange types a user cannot create directly. */
const HIDDEN_TYPES = new Set(['x-federation-upstream']);

const TYPE_HINT: Record<string, string> = {
  topic: 'Routes by pattern: * matches one word, # zero or more.',
  direct: 'Routes by exact routing key.',
  fanout: 'Copies every message to all bound queues and ignores the key.',
  headers: 'Routes by message headers instead of the routing key.',
};

export function CreateExchangeDrawer({
  connId,
  vhost,
  exchangeTypes,
  exchanges,
  onClose,
  onCreated,
}: {
  connId: string;
  vhost: string;
  exchangeTypes: string[];
  exchanges: TopologyNode[];
  onClose: () => void;
  onCreated: (name: string) => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState('topic');
  const [durable, setDurable] = useState(true);
  const [autoDelete, setAutoDelete] = useState(false);
  const [internal, setInternal] = useState(false);
  const [alternate, setAlternate] = useState('');
  const [delayedType, setDelayedType] = useState('direct');
  const [raw, setRaw] = useState<ArgumentRow[]>([]);

  const args = useMemo<Arguments>(() => {
    const a = parseArguments(raw);
    if (alternate) {
      a['alternate-exchange'] = alternate;
    }
    if (type === 'x-delayed-message') {
      a['x-delayed-type'] = delayedType;
    }
    return a;
  }, [raw, alternate, type, delayedType]);
  const issues = validateExchange({ name, type, durable, autoDelete, internal, arguments: args });
  const create = useMutation({
    mutationFn: () =>
      topologyApi.createExchange(connId, vhost, name, {
        type,
        durable,
        autoDelete,
        internal,
        arguments: args,
      }),
    onSuccess: () => onCreated(name),
  });
  const types = [...new Set([...CORE_TYPES, ...exchangeTypes])].filter((t) => !HIDDEN_TYPES.has(t));

  return (
    <Drawer
      title="New exchange"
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
            Create exchange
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
            placeholder="orders.events"
          />
          <EditIssues issues={issues} field="name" />
        </Field>
        <Field label="Type" hint={TYPE_HINT[type] ?? 'Exchange type from a plugin.'}>
          <div className="segmented" role="group" aria-label="Type">
            {types.map((t) => (
              <button type="button" key={t} aria-pressed={type === t} onClick={() => setType(t)}>
                {t}
              </button>
            ))}
          </div>
        </Field>
        {type === 'x-delayed-message' && (
          <Field label="Routing after the delay">
            <select
              className="input"
              value={delayedType}
              onChange={(e) => setDelayedType(e.target.value)}
            >
              {CORE_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Alternate exchange" hint="Receives messages no binding matches.">
          <select
            className="input input--mono"
            value={alternate}
            onChange={(e) => setAlternate(e.target.value)}
          >
            <option value="">None: unroutable messages are dropped</option>
            {exchanges
              .filter((x) => x.name && !x.missing)
              .map((x) => (
                <option key={x.id} value={x.name}>
                  {x.name}
                </option>
              ))}
          </select>
        </Field>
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
          <label className="check">
            <input
              type="checkbox"
              checked={internal}
              onChange={(e) => setInternal(e.target.checked)}
            />{' '}
            Internal
          </label>
        </div>
        <EditIssues issues={issues} field="durable" />
        <EditIssues issues={issues} field="internal" />
      </section>
      <section className="form-section">
        <h3 className="form-section__title">Other arguments</h3>
        <RawArguments rows={raw} onChange={setRaw} />
      </section>
    </Drawer>
  );
}
