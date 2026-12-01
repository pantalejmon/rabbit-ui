import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import {
  QUEUE_ARGS,
  coerceArg,
  displayName,
  topicMatches,
  validateExchange,
  validateQueue,
  type Arguments,
  type EditIssue,
  type QueueKind,
  type TopologyNode,
} from '@rabbit-ui/core';
import { api, problemOf } from '../../lib/api';
import { Drawer } from '../../components/Drawer';
import { Led, ProblemNotice, Tag } from '../../components/primitives';

function issuesFor(issues: readonly EditIssue[], field: string) {
  return issues
    .filter((i) => i.field === field)
    .map((i, n) => (
      <span
        key={n}
        className={i.severity === 'error' ? 'field__error' : 'field__hint'}
        style={i.severity === 'warning' ? { color: 'var(--warn)' } : undefined}
      >
        {i.message}
      </span>
    ));
}

function errorText(e: unknown) {
  const p = problemOf(e);
  const d = Array.isArray(p.details)
    ? (p.details as Array<{ message?: string }>).map((x) => x.message).join(' · ')
    : '';
  return d || p.message;
}

/** Free-form key / value argument rows (typed: numbers and booleans are detected). */
function RawArgs({
  rows,
  onChange,
}: {
  rows: Array<[string, string]>;
  onChange: (r: Array<[string, string]>) => void;
}) {
  return (
    <div className="raw-args">
      {rows.map(([k, v], i) => (
        <div key={i} className="raw-args__row">
          <input
            className="input input--mono"
            value={k}
            placeholder="x-argument"
            onChange={(e) => onChange(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))}
          />
          <input
            className="input input--mono"
            value={v}
            placeholder="value"
            onChange={(e) => onChange(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))}
          />
          <button
            type="button"
            className="btn btn--ghost btn--icon btn--sm"
            aria-label="Remove argument"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
          >
            <Trash2 size={12} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        onClick={() => onChange([...rows, ['', '']])}
      >
        <Plus size={12} /> argument
      </button>
    </div>
  );
}

function parseRaw(rows: Array<[string, string]>): Arguments {
  const out: Arguments = {};
  for (const [k, v] of rows) {
    if (!k.trim()) continue;
    out[k.trim()] =
      v === 'true'
        ? true
        : v === 'false'
          ? false
          : v !== '' && !Number.isNaN(Number(v))
            ? Number(v)
            : v;
  }
  return out;
}

// ------------------------------------------------------------------ exchange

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
  const [ae, setAe] = useState('');
  const [delayedType, setDelayedType] = useState('direct');
  const [raw, setRaw] = useState<Array<[string, string]>>([]);

  const args = useMemo<Arguments>(() => {
    const a = parseRaw(raw);
    if (ae) a['alternate-exchange'] = ae;
    if (type === 'x-delayed-message') a['x-delayed-type'] = delayedType;
    return a;
  }, [raw, ae, type, delayedType]);
  const issues = validateExchange({ name, type, durable, autoDelete, internal, arguments: args });
  const create = useMutation({
    mutationFn: () =>
      api.createExchange(connId, vhost, name, {
        type,
        durable,
        autoDelete,
        internal,
        arguments: args,
      }),
    onSuccess: () => onCreated(name),
  });
  const types = [...new Set(['direct', 'fanout', 'topic', 'headers', ...exchangeTypes])].filter(
    (t) => t !== 'x-federation-upstream',
  );

  return (
    <Drawer
      eyebrow="NEW"
      title={`Exchange in ${vhost}`}
      onClose={onClose}
      footer={
        <>
          {create.isError && (
            <span className="field__error" style={{ flex: 1 }}>
              {errorText(create.error)}
            </span>
          )}
          <span style={{ flex: create.isError ? 0 : 1 }} />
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
      <div className="form-section">
        <label className="field">
          <span className="label">Name</span>
          <input
            className="input input--mono"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            placeholder="orders.events"
          />
          {issuesFor(issues, 'name')}
        </label>
        <div className="field">
          <span className="label">Type</span>
          <div className="segmented" role="group">
            {types.map((t) => (
              <button type="button" key={t} aria-pressed={type === t} onClick={() => setType(t)}>
                {t}
              </button>
            ))}
          </div>
          <span className="field__hint">
            {type === 'topic'
              ? 'Routes by pattern: * matches one word, # zero or more.'
              : type === 'direct'
                ? 'Routes by exact routing key.'
                : type === 'fanout'
                  ? 'Copies every message to all bound queues; ignores the key.'
                  : type === 'headers'
                    ? 'Routes by message headers instead of the routing key.'
                    : 'Plugin exchange type.'}
          </span>
        </div>
        {type === 'x-delayed-message' && (
          <label className="field">
            <span className="label">Delayed type</span>
            <select
              className="input"
              value={delayedType}
              onChange={(e) => setDelayedType(e.target.value)}
            >
              {['direct', 'topic', 'fanout', 'headers'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span className="label">Alternate exchange</span>
          <select className="input input--mono" value={ae} onChange={(e) => setAe(e.target.value)}>
            <option value="">none – unroutable messages are dropped</option>
            {exchanges
              .filter((x) => x.name && !x.missing)
              .map((x) => (
                <option key={x.id} value={x.name}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
        <div className="chips" style={{ gap: 'var(--space-4)' }}>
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
        {issuesFor(issues, 'durable')}
        {issuesFor(issues, 'internal')}
      </div>
      <div className="form-section">
        <span className="label">Other arguments</span>
        <RawArgs rows={raw} onChange={setRaw} />
      </div>
    </Drawer>
  );
}

// --------------------------------------------------------------------- queue

export function CreateQueueDrawer({
  connId,
  vhost,
  defaultType,
  exchanges,
  onClose,
  onCreated,
}: {
  connId: string;
  vhost: string;
  defaultType: QueueKind;
  exchanges: TopologyNode[];
  onClose: () => void;
  onCreated: (name: string) => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<QueueKind>(defaultType);
  const [durable, setDurable] = useState(true);
  const [autoDelete, setAutoDelete] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [raw, setRaw] = useState<Array<[string, string]>>([]);
  const [bindTo, setBindTo] = useState('');
  const [bindKey, setBindKey] = useState('');

  const specs = QUEUE_ARGS.filter((a) => a.appliesTo.includes(type));
  const args = useMemo<Arguments>(() => {
    const a = parseRaw(raw);
    for (const s of specs) {
      const v = values[s.key];
      if (v !== undefined && v !== '' && !(s.type === 'bool' && v === 'false'))
        a[s.key] = coerceArg(s, v);
    }
    return a;
  }, [raw, values, specs]);
  const input = {
    name,
    type,
    durable: type === 'classic' ? durable : true,
    autoDelete: type === 'classic' ? autoDelete : false,
    arguments: args,
  };
  const issues = validateQueue(input);

  const create = useMutation({
    mutationFn: async () => {
      await api.createQueue(connId, vhost, name, input);
      if (bindTo) {
        await api.createBinding(connId, {
          vhost,
          source: bindTo,
          destinationType: 'queue',
          destination: name,
          routingKey: bindKey,
          arguments: {},
        });
      }
    },
    onSuccess: () => onCreated(name),
  });

  return (
    <Drawer
      eyebrow="NEW"
      title={`Queue in ${vhost}`}
      onClose={onClose}
      footer={
        <>
          {create.isError && (
            <span className="field__error" style={{ flex: 1 }}>
              {errorText(create.error)}
            </span>
          )}
          <span style={{ flex: create.isError ? 0 : 1 }} />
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
      <div className="form-section">
        <label className="field">
          <span className="label">Name</span>
          <input
            className="input input--mono"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            placeholder="orders.created"
          />
          {issuesFor(issues, 'name')}
        </label>
        <div className="field">
          <span className="label">Type</span>
          <div className="segmented" role="group">
            {(['classic', 'quorum', 'stream'] as const).map((t) => (
              <button type="button" key={t} aria-pressed={type === t} onClick={() => setType(t)}>
                {t}
              </button>
            ))}
          </div>
          <span className="field__hint">
            {type === 'quorum'
              ? 'Replicated, durable, data-safe. The default choice for important messages.'
              : type === 'stream'
                ? 'Append-only log: consumers read without removing messages; replay by offset.'
                : 'Single-node queue. Fast; not replicated.'}
          </span>
        </div>
        {type === 'classic' && (
          <div className="chips" style={{ gap: 'var(--space-4)' }}>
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
        {issuesFor(issues, 'durable')}
        {issuesFor(issues, 'autoDelete')}
      </div>

      <div className="form-section">
        <span className="label">Arguments · {type}</span>
        <div className="form-grid">
          {specs.map((s) => {
            const v = values[s.key] ?? '';
            const set = (x: string) => setValues({ ...values, [s.key]: x });
            return (
              <label
                key={s.key}
                className={`field${s.type === 'bool' ? ' span-2' : ''}`}
                title={s.key}
              >
                {s.type === 'bool' ? (
                  <span className="check">
                    <input
                      type="checkbox"
                      checked={v === 'true'}
                      onChange={(e) => set(String(e.target.checked))}
                    />{' '}
                    {s.label}
                  </span>
                ) : (
                  <>
                    <span className="field__label">
                      <span className="label">{s.label}</span>
                      {s.unit && <span className="label">{s.unit}</span>}
                    </span>
                    {s.type === 'enum' ? (
                      <select className="input" value={v} onChange={(e) => set(e.target.value)}>
                        <option value="">default</option>
                        {s.options!.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    ) : s.key === 'x-dead-letter-exchange' ? (
                      <select
                        className="input input--mono"
                        value={v}
                        onChange={(e) => set(e.target.value)}
                      >
                        <option value="">none</option>
                        {exchanges
                          .filter((x) => x.name && !x.missing)
                          .map((x) => (
                            <option key={x.id}>{x.name}</option>
                          ))}
                      </select>
                    ) : (
                      <input
                        className="input input--mono"
                        value={v}
                        inputMode={s.type === 'int' ? 'numeric' : undefined}
                        onChange={(e) => set(e.target.value)}
                        placeholder={s.type === 'duration' ? '7D' : ''}
                      />
                    )}
                  </>
                )}
                <span className="field__hint">{s.help}</span>
                {issuesFor(issues, `arguments.${s.key}`)}
              </label>
            );
          })}
        </div>
        <span className="label">Other arguments</span>
        <RawArgs rows={raw} onChange={setRaw} />
      </div>

      <div className="form-section">
        <span className="label">Bind right away · optional</span>
        <div className="form-grid">
          <label className="field">
            <span className="label">Exchange</span>
            <select
              className="input input--mono"
              value={bindTo}
              onChange={(e) => setBindTo(e.target.value)}
            >
              <option value="">don't bind</option>
              {exchanges
                .filter((x) => x.name && !x.missing && !x.builtin)
                .map((x) => (
                  <option key={x.id} value={x.name}>
                    {x.name} · {x.type}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            <span className="label">Routing key</span>
            <input
              className="input input--mono"
              value={bindKey}
              onChange={(e) => setBindKey(e.target.value)}
              disabled={!bindTo}
              placeholder="order.#"
            />
          </label>
        </div>
      </div>
      {issues
        .filter((i) => i.severity === 'info')
        .map((i) => (
          <p key={i.message} className="faint small">
            {i.message}
          </p>
        ))}
    </Drawer>
  );
}

// ------------------------------------------------------------------- binding

export function BindingDialog({
  connId,
  source,
  target,
  onClose,
  onCreated,
}: {
  connId: string;
  source: TopologyNode;
  target: TopologyNode;
  onClose: () => void;
  onCreated: () => void;
}) {
  const isHeaders = source.type === 'headers';
  const [key, setKey] = useState(
    source.type === 'fanout' ? '' : source.type === 'topic' ? '#' : target.name,
  );
  const [match, setMatch] = useState<'all' | 'any'>('all');
  const [headers, setHeaders] = useState<Array<[string, string]>>([['', '']]);
  const [sample, setSample] = useState('');
  const args: Arguments = isHeaders ? { 'x-match': match, ...parseRaw(headers) } : {};
  const create = useMutation({
    mutationFn: () =>
      api.createBinding(connId, {
        vhost: source.vhost,
        source: source.name,
        destinationType: target.kind === 'queue' ? 'queue' : 'exchange',
        destination: target.name,
        routingKey: isHeaders ? '' : key,
        arguments: args,
      }),
    onSuccess: onCreated,
  });

  const sampleMatches =
    sample === ''
      ? undefined
      : source.type === 'topic'
        ? topicMatches(key, sample)
        : source.type === 'direct'
          ? key === sample
          : source.type === 'fanout'
            ? true
            : undefined;

  return (
    <Drawer
      eyebrow="BIND"
      title={`${displayName(source)} → ${displayName(target)}`}
      onClose={onClose}
      footer={
        <>
          {create.isError && (
            <span className="field__error" style={{ flex: 1 }}>
              {errorText(create.error)}
            </span>
          )}
          <span style={{ flex: create.isError ? 0 : 1 }} />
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
      <div className="form-section">
        <div className="chips">
          <Tag tone="accent">{source.type}</Tag>
          <Tag plain>{target.kind}</Tag>
        </div>
        {source.type === 'fanout' ? (
          <p className="muted small">
            Fanout exchanges ignore the routing key – every message is copied to this {target.kind}.
          </p>
        ) : isHeaders ? (
          <>
            <div className="field">
              <span className="label">Match</span>
              <div className="segmented" role="group">
                {(['all', 'any'] as const).map((m) => (
                  <button
                    type="button"
                    key={m}
                    aria-pressed={match === m}
                    onClick={() => setMatch(m)}
                  >
                    {m} headers
                  </button>
                ))}
              </div>
            </div>
            <span className="label">Headers</span>
            <RawArgs rows={headers} onChange={setHeaders} />
            <p className="faint small">
              A message matches when {match === 'all' ? 'every' : 'at least one'} header above is
              present with the same value. Keys starting with x- are ignored.
            </p>
          </>
        ) : (
          <>
            <label className="field">
              <span className="label">
                {source.type === 'topic' ? 'Binding pattern' : 'Routing key'}
              </span>
              <input
                className="input input--mono"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                autoFocus
              />
              {source.type === 'topic' && (
                <span className="field__hint">
                  * matches exactly one word, # matches zero or more words.
                </span>
              )}
            </label>
            <label className="field">
              <span className="label">Try a routing key</span>
              <input
                className="input input--mono"
                value={sample}
                onChange={(e) => setSample(e.target.value)}
                placeholder="order.eu.created"
              />
              {sampleMatches !== undefined && (
                <span
                  className="field__hint"
                  style={{ color: sampleMatches ? 'var(--ok)' : 'var(--text-3)' }}
                >
                  <Led tone={sampleMatches ? 'ok' : 'off'} />{' '}
                  {sampleMatches ? 'matches this binding' : 'does not match'}
                </span>
              )}
            </label>
          </>
        )}
      </div>
      {create.isError && <ProblemNotice problem={problemOf(create.error)} />}
    </Drawer>
  );
}
