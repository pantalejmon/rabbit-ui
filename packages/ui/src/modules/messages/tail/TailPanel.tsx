import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Play, Radio, Square } from 'lucide-react';
import { tailBinding, tailPatternHint } from '@rabbit-ui/core/messages/tail.logic';
import { brokerApi } from '@platform/api/broker.api';
import { useWriteAccess } from '@platform/connections/useWriteAccess';
import { fmtTime } from '@platform/format/format.util';
import { Field } from '@platform/ui/Field';
import { Panel } from '@platform/ui/Panel';
import { useAmqpAccess } from '../useAmqpAccess';
import { MessageList } from '../viewer/MessageList';
import { TailControls } from './TailControls';
import { TAIL_BUFFER, useTail } from './useTail';
import type { ShownMessage } from './tail.dto';
import type { JSX } from 'react';

function matches(shownMessage: ShownMessage, text: string): boolean {
  const needle = text.toLowerCase();
  return (
    shownMessage.routing_key.toLowerCase().includes(needle) ||
    (shownMessage.payload_encoding === 'string' &&
      shownMessage.payload.toLowerCase().includes(needle))
  );
}

/** Watches the messages an exchange routes, through a temporary queue bound to it. */
export function TailPanel({
  connId,
  vhost,
  initialExchange,
}: {
  connId: string;
  vhost: string;
  initialExchange: string | undefined;
}): JSX.Element {
  const access = useWriteAccess(connId, 'message.tail');
  const amqp = useAmqpAccess(connId);
  const tail = useTail(connId);
  const [exchangeName, setExchangeName] = useState(initialExchange ?? '');
  const [pattern, setPattern] = useState('');
  const [filter, setFilter] = useState('');

  const exchanges = useQuery({
    queryKey: ['exchanges', connId, vhost],
    queryFn: () => brokerApi.exchanges(connId, vhost),
  });
  const choices = (exchanges.data ?? []).filter(
    (exchange) => exchange.name !== '' && !exchange.internal,
  );
  const exchange = choices.find((choice) => choice.name === exchangeName);
  const binding = exchange ? tailBinding(exchange.name, exchange.type, pattern) : undefined;
  const bindingError = binding && 'error' in binding ? binding.error : undefined;
  const running = tail.state.status === 'starting' || tail.state.status === 'live';
  const blocked = access.writable ? amqp.reason : access.reason;
  const canStart = !running && !!exchange && !bindingError && !blocked;
  const shown = filter
    ? tail.messages.filter((message) => matches(message, filter))
    : tail.messages;

  return (
    <div className="messages-layout">
      <div className="messages-layout__main">
        <Panel
          title="Messages"
          meta={`${shown.length} of the last ${TAIL_BUFFER}, newest first`}
          flush
        >
          <TailControls
            state={tail.state}
            paused={tail.paused}
            held={tail.held}
            filter={filter}
            onFilter={setFilter}
            onPause={tail.setPaused}
            onClear={tail.clear}
          />
          {tail.state.status === 'idle' && tail.messages.length === 0 ? (
            <p className="panel__empty messages-empty">
              <Radio /> Pick an exchange and start the tail to watch messages as they pass.
            </p>
          ) : (
            <MessageList
              messages={shown}
              emptyText={filter ? 'No message matches the filter.' : 'Waiting for messages…'}
              label={(shownMessage) => fmtTime(new Date(shownMessage.receivedAt))}
              keyOf={(shownMessage) => shownMessage.seq}
              openFirst={false}
            />
          )}
        </Panel>
      </div>

      <aside className="messages-layout__side">
        <Panel title="Tail">
          <Field label="Exchange">
            <select
              className="input input--mono"
              value={exchangeName}
              disabled={running}
              onChange={(event) => setExchangeName(event.target.value)}
            >
              <option value="">Choose an exchange</option>
              {choices.map((choice) => (
                <option key={choice.name} value={choice.name}>
                  {choice.name} ({choice.type})
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Routing key"
            hint={exchange ? tailPatternHint(exchange.type) : undefined}
            error={pattern || exchange?.type === 'direct' ? bindingError : undefined}
          >
            <input
              className="input input--mono"
              value={pattern}
              disabled={running}
              placeholder={exchange?.type === 'topic' ? '#' : ''}
              onChange={(event) => setPattern(event.target.value)}
            />
          </Field>
          <ul className="side-effects" aria-label="Side effects">
            <li className="side-effects__item side-effects__item--warn">
              Creates a temporary queue bound to the exchange. Every matching message is copied into
              it, so the broker routes one more copy per message while the tail runs.
            </li>
            <li className="side-effects__item">
              The queue is exclusive and disappears when the tail stops or this page closes.
            </li>
          </ul>
          {running ? (
            <button className="btn publish-button" onClick={tail.stop}>
              <Square /> Stop tail
            </button>
          ) : (
            <button
              className="btn btn--primary publish-button"
              disabled={!canStart}
              title={blocked}
              onClick={() => tail.start({ vhost, exchange: exchangeName, pattern })}
            >
              <Play /> Start tail
            </button>
          )}
          {blocked && <p className="field__hint">{blocked}</p>}
        </Panel>
      </aside>
    </div>
  );
}
