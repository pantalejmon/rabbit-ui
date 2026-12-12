import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import type { EditIssue } from '@rabbit-ui/core/topology/object-validation.dto';
import { Field } from '@platform/ui/Field';
import { EditIssues } from './EditIssues';
import { RawArguments } from './RawArguments';
import { DELAYED_EXCHANGE } from './exchange-form.logic';
import type { ExchangeFormState } from './exchange-form.dto';
import type { JSX } from 'react';

const CORE_TYPES = ['direct', 'fanout', 'topic', 'headers'];
/** Exchange types a user cannot create directly. */
const HIDDEN_TYPES = new Set(['x-federation-upstream']);

const TYPE_HINT: Record<string, string> = {
  topic: 'Routes by pattern: * matches one word, # zero or more.',
  direct: 'Routes by exact routing key.',
  fanout: 'Copies every message to all bound queues and ignores the key.',
  headers: 'Routes by message headers instead of the routing key.',
};

/** Name, type, flags and arguments of an exchange – for creating and for editing one. */
export function ExchangeFormFields({
  state,
  onChange,
  exchangeTypes,
  exchanges,
  issues,
}: {
  state: ExchangeFormState;
  onChange: (state: ExchangeFormState) => void;
  exchangeTypes: string[];
  exchanges: TopologyNode[];
  issues: readonly EditIssue[];
}): JSX.Element {
  const set = (change: Partial<ExchangeFormState>) => onChange({ ...state, ...change });
  const types = [...new Set([...CORE_TYPES, ...exchangeTypes, state.type])].filter(
    (exchangeType) => !HIDDEN_TYPES.has(exchangeType),
  );
  return (
    <>
      <section className="form-section">
        <Field label="Name">
          <input
            className="input input--mono"
            value={state.name}
            onChange={(event) => set({ name: event.target.value })}
            autoFocus
            placeholder="orders.events"
          />
          <EditIssues issues={issues} field="name" />
        </Field>
        <Field label="Type" hint={TYPE_HINT[state.type] ?? 'Exchange type from a plugin.'}>
          <div className="segmented" role="group" aria-label="Type">
            {types.map((type) => (
              <button
                type="button"
                key={type}
                aria-pressed={state.type === type}
                onClick={() => set({ type: type })}
              >
                {type}
              </button>
            ))}
          </div>
        </Field>
        {state.type === DELAYED_EXCHANGE && (
          <Field label="Routing after the delay">
            <select
              className="input"
              value={state.delayedType}
              onChange={(event) => set({ delayedType: event.target.value })}
            >
              {CORE_TYPES.map((exchangeType) => (
                <option key={exchangeType}>{exchangeType}</option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Alternate exchange" hint="Receives messages no binding matches.">
          <select
            className="input input--mono"
            value={state.alternate}
            onChange={(event) => set({ alternate: event.target.value })}
          >
            <option value="">None: unroutable messages are dropped</option>
            {exchanges
              .filter(
                (exchange) => exchange.name && !exchange.missing && exchange.name !== state.name,
              )
              .map((exchange) => (
                <option key={exchange.id} value={exchange.name}>
                  {exchange.name}
                </option>
              ))}
          </select>
        </Field>
        <div className="check-row">
          <label className="check">
            <input
              type="checkbox"
              checked={state.durable}
              onChange={(event) => set({ durable: event.target.checked })}
            />{' '}
            Durable
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={state.autoDelete}
              onChange={(event) => set({ autoDelete: event.target.checked })}
            />{' '}
            Auto-delete
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={state.internal}
              onChange={(event) => set({ internal: event.target.checked })}
            />{' '}
            Internal
          </label>
        </div>
        <EditIssues issues={issues} field="durable" />
        <EditIssues issues={issues} field="internal" />
      </section>
      <section className="form-section">
        <h3 className="form-section__title">Other arguments</h3>
        <RawArguments rows={state.raw} onChange={(raw) => set({ raw })} />
      </section>
    </>
  );
}
