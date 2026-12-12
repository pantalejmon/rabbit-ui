import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Arguments } from '@rabbit-ui/core/management/resources.dto';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { TopologyEdge, TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { topicMatches } from '@rabbit-ui/core/topology/routing.logic';
import { problemText } from '@platform/api/http.util';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import { StatusDot } from '@platform/ui/StatusDot';
import { topologyApi } from '../topology.api';
import { RawArguments } from './RawArguments';
import { argumentRows, parseArguments, type ArgumentRow } from './raw-arguments';

type HeadersMatch = 'all' | 'any';

function initialKey(source: TopologyNode, target: TopologyNode): string {
  if (source.type === 'fanout') {
    return '';
  }
  return source.type === 'topic' ? '#' : target.name;
}

/** Whether a sample routing key would pass the binding; undefined when the type cannot tell. */
function sampleMatches(
  exchangeType: string,
  bindingKey: string,
  sample: string,
): boolean | undefined {
  if (sample === '') {
    return undefined;
  }
  switch (exchangeType) {
    case 'topic':
      return topicMatches(bindingKey, sample);
    case 'direct':
      return bindingKey === sample;
    case 'fanout':
      return true;
    default:
      return undefined;
  }
}

/** A binding being edited: the edge and the key the broker knows it by. */
export interface EditedBinding {
  edge: TopologyEdge;
  propertiesKey: string;
}

/** Creates a binding drawn on the graph, or edits one (`existing`) – docs/editing.md#bindings. */
export function BindingDrawer({
  connId,
  source,
  target,
  existing,
  onClose,
}: {
  connId: string;
  source: TopologyNode;
  target: TopologyNode;
  existing?: EditedBinding | undefined;
  onClose: () => void;
}) {
  const isHeaders = source.type === 'headers';
  const existingArgs = existing?.edge.arguments ?? {};
  const [key, setKey] = useState(() =>
    existing ? (existing.edge.routingKey ?? '') : initialKey(source, target),
  );
  const [match, setMatch] = useState<HeadersMatch>(() =>
    String(existingArgs['x-match'] ?? 'all').startsWith('any') ? 'any' : 'all',
  );
  const [headers, setHeaders] = useState<ArgumentRow[]>(() =>
    argumentRows(existingArgs, ['x-match']),
  );
  const [sample, setSample] = useState('');
  // other exchange types keep the arguments they have: this form edits only the key
  const args: Arguments = isHeaders
    ? { 'x-match': match, ...parseArguments(headers) }
    : existingArgs;
  const ref = {
    vhost: source.vhost,
    source: source.name,
    destinationType: target.kind === 'queue' ? ('queue' as const) : ('exchange' as const),
    destination: target.name,
  };
  const routingKey = isHeaders ? '' : key;
  const save = useMutation({
    mutationFn: async () => {
      if (existing) {
        await topologyApi.replaceBinding(connId, ref, existing.propertiesKey, routingKey, args);
      } else {
        await topologyApi.createBinding(connId, ref, routingKey, args);
      }
    },
    onSuccess: onClose,
  });
  const matches = sampleMatches(source.type, key, sample);

  return (
    <Drawer
      title={existing ? 'Edit binding' : 'New binding'}
      subtitle={`From ${displayName(source)} (${source.type}) to ${target.kind} ${displayName(target)}`}
      onClose={onClose}
      footer={
        <>
          {save.isError && <span className="field__error">{problemText(save.error)}</span>}
          <span style={{ flex: 1 }} />
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            onClick={() => save.mutate()}
            disabled={save.isPending}
          >
            {existing ? 'Save binding' : 'Create binding'}
          </button>
        </>
      }
    >
      <section className="form-section">
        {existing && (
          <p className="text-2">
            RabbitMQ cannot change a binding: saving adds the new one, then removes this one.
          </p>
        )}
        {source.type === 'fanout' && (
          <p className="text-2">
            Fanout exchanges ignore the routing key: every message is copied to this {target.kind}.
          </p>
        )}
        {isHeaders && (
          <>
            <Field
              label="Match"
              hint={`A message matches when ${match === 'all' ? 'every' : 'at least one'} header below is present with the same value. Keys starting with x- are ignored.`}
            >
              <div className="segmented" role="group" aria-label="Match">
                <button
                  type="button"
                  aria-pressed={match === 'all'}
                  onClick={() => setMatch('all')}
                >
                  All headers
                </button>
                <button
                  type="button"
                  aria-pressed={match === 'any'}
                  onClick={() => setMatch('any')}
                >
                  Any header
                </button>
              </div>
            </Field>
            <RawArguments
              rows={headers}
              onChange={setHeaders}
              keyPlaceholder="Header"
              addLabel="Add header"
            />
          </>
        )}
        {!isHeaders && source.type !== 'fanout' && (
          <>
            <Field
              label={source.type === 'topic' ? 'Binding pattern' : 'Routing key'}
              hint={
                source.type === 'topic'
                  ? '* matches exactly one word, # matches zero or more words.'
                  : undefined
              }
            >
              <input
                className="input input--mono"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                autoFocus
              />
            </Field>
            <Field label="Try a routing key" optional>
              <input
                className="input input--mono"
                value={sample}
                onChange={(event) => setSample(event.target.value)}
                placeholder="order.eu.created"
              />
              {matches !== undefined && (
                <span className={matches ? 'field__hint text-ok' : 'field__hint'}>
                  <StatusDot tone={matches ? 'ok' : 'off'} />{' '}
                  {matches ? 'Matches this binding' : 'Does not match'}
                </span>
              )}
            </Field>
          </>
        )}
      </section>
    </Drawer>
  );
}
