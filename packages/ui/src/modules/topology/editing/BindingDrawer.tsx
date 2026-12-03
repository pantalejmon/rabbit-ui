import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Arguments } from '@rabbit-ui/core/management/resources';
import { displayName, type TopologyNode } from '@rabbit-ui/core/topology/model';
import { topicMatches } from '@rabbit-ui/core/topology/routing';
import { problemText } from '@platform/api/http';
import { Drawer } from '@platform/ui/Drawer';
import { Field } from '@platform/ui/Field';
import { StatusDot } from '@platform/ui/StatusDot';
import { topologyApi } from '../topology.api';
import { RawArguments } from './RawArguments';
import { parseArguments, type ArgumentRow } from './raw-arguments';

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

export function BindingDrawer({
  connId,
  source,
  target,
  onClose,
}: {
  connId: string;
  source: TopologyNode;
  target: TopologyNode;
  onClose: () => void;
}) {
  const isHeaders = source.type === 'headers';
  const [key, setKey] = useState(() => initialKey(source, target));
  const [match, setMatch] = useState<HeadersMatch>('all');
  const [headers, setHeaders] = useState<ArgumentRow[]>([{ key: '', value: '' }]);
  const [sample, setSample] = useState('');
  const args: Arguments = isHeaders ? { 'x-match': match, ...parseArguments(headers) } : {};
  const create = useMutation({
    mutationFn: () =>
      topologyApi.createBinding(
        connId,
        {
          vhost: source.vhost,
          source: source.name,
          destinationType: target.kind === 'queue' ? 'queue' : 'exchange',
          destination: target.name,
        },
        isHeaders ? '' : key,
        args,
      ),
    onSuccess: onClose,
  });
  const matches = sampleMatches(source.type, key, sample);

  return (
    <Drawer
      title="New binding"
      subtitle={`From ${displayName(source)} (${source.type}) to ${target.kind} ${displayName(target)}`}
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
            onClick={() => create.mutate()}
            disabled={create.isPending}
          >
            Create binding
          </button>
        </>
      }
    >
      <section className="form-section">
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
                onChange={(e) => setKey(e.target.value)}
                autoFocus
              />
            </Field>
            <Field label="Try a routing key" optional>
              <input
                className="input input--mono"
                value={sample}
                onChange={(e) => setSample(e.target.value)}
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
