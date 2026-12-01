import { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import {
  buildAmqpUri,
  effectiveVhost,
  isLocalUri,
  parseAmqpUri,
  type AmqpUriParts,
  type ConnectionSummary,
  type ShovelEndpointForm,
  type ShovelIssue,
} from '@rabbit-ui/core';
import { api } from '../../lib/api';
import { connectionForUri } from './describe';

type Mode = 'local' | 'connection' | 'custom';

function modeOf(uri: string, connections: readonly ConnectionSummary[]): Mode {
  try {
    if (isLocalUri(parseAmqpUri(uri))) return 'local';
  } catch {
    return 'custom';
  }
  return connectionForUri(uri, connections) ? 'connection' : 'custom';
}

function safeParse(uri: string): AmqpUriParts | undefined {
  try {
    return parseAmqpUri(uri);
  } catch {
    return undefined;
  }
}

/** URI pointing at a saved connection – the password stays `***` and is filled in by the server. */
export function uriForConnection(c: ConnectionSummary, vhost: string): string {
  const base = parseAmqpUri(c.amqpUrl!);
  const username = base.username ?? (c.auth.type === 'basic' ? c.auth.username : undefined);
  return buildAmqpUri({
    ...base,
    username,
    password: username ? (base.password ?? '***') : undefined,
    vhost: vhost === '/' ? undefined : vhost,
  });
}

export function localUri(vhost: string): string {
  return buildAmqpUri({
    scheme: 'amqp',
    host: '',
    vhost: vhost === '/' ? undefined : vhost,
    params: [],
  });
}

export function Issues({ issues, field }: { issues: readonly ShovelIssue[]; field: string }) {
  const list = issues.filter((i) => i.field === field || i.field.startsWith(`${field}.`));
  if (!list.length) return null;
  return (
    <>
      {list.map((i, n) => (
        <span
          key={n}
          className={i.severity === 'error' ? 'field__error' : 'field__hint'}
          style={i.severity === 'warning' ? { color: 'var(--warn)' } : undefined}
        >
          {i.message}
        </span>
      ))}
    </>
  );
}

export function EndpointEditor<E extends ShovelEndpointForm>({
  side,
  value,
  onChange,
  connId,
  connections,
  issues,
}: {
  side: 'src' | 'dest';
  value: E;
  onChange: (e: E) => void;
  connId: string;
  connections: readonly ConnectionSummary[];
  issues: readonly ShovelIssue[];
}) {
  const uri = value.uris[0] ?? '';
  const [mode, setMode] = useState<Mode>(() => modeOf(uri, connections));
  const parts = safeParse(uri);
  const linked = mode === 'connection' ? connectionForUri(uri, connections) : undefined;
  const amqpConnections = connections.filter((c) => c.amqpUrl);
  // Management API used for vhost / queue / exchange pickers.
  const pickerConn = mode === 'local' ? connId : linked?.id;
  const vhost = parts ? effectiveVhost(parts) : '/';
  const set = (patch: Partial<ShovelEndpointForm>) => onChange({ ...value, ...patch });
  const setUri = (u: string) => set({ uris: [u, ...value.uris.slice(1)] });
  const listId = useId();

  const vhosts = useQuery({
    queryKey: ['vhosts', pickerConn],
    queryFn: () => api.vhosts(pickerConn!),
    enabled: !!pickerConn,
    staleTime: 30_000,
  });
  const objects = useQuery({
    queryKey: ['shovel-objects', pickerConn, vhost, value.target],
    queryFn: async () =>
      value.target === 'exchange'
        ? (await api.exchanges(pickerConn!, vhost))
            .map((x) => x.name)
            .filter((n) => n && !n.startsWith('amq.'))
        : (await api.queues(pickerConn!, vhost)).map((q) => q.name),
    enabled: !!pickerConn && (value.target === 'queue' || value.target === 'exchange'),
    staleTime: 15_000,
    retry: false,
  });

  const switchMode = (m: Mode) => {
    setMode(m);
    if (m === 'local') setUri(localUri(vhost === '?' ? '/' : vhost));
    if (m === 'connection' && amqpConnections[0]) setUri(uriForConnection(amqpConnections[0], '/'));
    if (m === 'custom' && (!parts || isLocalUri(parts)))
      setUri('amqp://user:password@host:5672/%2F');
  };

  const label = side === 'src' ? 'Source' : 'Destination';
  const targets =
    side === 'src'
      ? (['queue', 'exchange'] as const)
      : (['queue', 'exchange', 'original'] as const);

  return (
    <div className="form-section">
      <span className="label">
        {side === 'src' ? '02' : '03'} · {label}
      </span>

      <div className="field">
        <span className="label">Broker</span>
        <div className="segmented" role="group" aria-label={`${label} broker`}>
          <button type="button" aria-pressed={mode === 'local'} onClick={() => switchMode('local')}>
            this broker
          </button>
          <button
            type="button"
            aria-pressed={mode === 'connection'}
            onClick={() => switchMode('connection')}
            disabled={amqpConnections.length === 0}
            title={amqpConnections.length === 0 ? 'No saved connection has an AMQP URL' : undefined}
          >
            saved connection
          </button>
          <button
            type="button"
            aria-pressed={mode === 'custom'}
            onClick={() => switchMode('custom')}
          >
            custom URI
          </button>
        </div>
      </div>

      <div className="form-grid">
        {mode === 'connection' && (
          <label className="field">
            <span className="label">Connection</span>
            <select
              className="input"
              value={linked?.id ?? ''}
              onChange={(e) => {
                const c = amqpConnections.find((x) => x.id === e.target.value);
                if (c) setUri(uriForConnection(c, vhost));
              }}
            >
              {!linked && <option value="">choose…</option>}
              {amqpConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.environment}
                </option>
              ))}
            </select>
            <span className="field__hint">
              Credentials are taken from the saved connection on the server.
            </span>
          </label>
        )}

        {(mode === 'local' || mode === 'connection') && (
          <label className="field">
            <span className="label">Vhost</span>
            <select
              className="input input--mono"
              value={vhost}
              onChange={(e) =>
                setUri(
                  mode === 'local'
                    ? localUri(e.target.value)
                    : uriForConnection(linked!, e.target.value),
                )
              }
            >
              {!(vhosts.data ?? []).some((v) => v.name === vhost) && (
                <option value={vhost}>{vhost}</option>
              )}
              {(vhosts.data ?? []).map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {mode === 'custom' && <UriBuilder uri={uri} onChange={setUri} />}

        <label className="field span-2">
          <span className="field__label">
            <span className="label">URI</span>
            <span className="label">
              {value.uris.length > 1 ? `${value.uris.length} uris · failover` : 'generated'}
            </span>
          </span>
          <input
            className="input input--mono"
            value={uri}
            onChange={(e) => {
              setUri(e.target.value);
              setMode(modeOf(e.target.value, connections));
            }}
            spellCheck={false}
            aria-invalid={issues.some(
              (i) => i.field === `${side}.uris.0` && i.severity === 'error',
            )}
          />
          <Issues issues={issues} field={`${side}.uris.0`} />
        </label>

        {value.uris.slice(1).map((u, i) => (
          <label className="field span-2" key={i}>
            <span className="field__label">
              <span className="label">Failover URI {i + 2}</span>
              <button
                type="button"
                className="btn btn--ghost btn--icon btn--sm"
                aria-label="Remove failover URI"
                onClick={() => set({ uris: value.uris.filter((_, j) => j !== i + 1) })}
              >
                <Trash2 size={12} />
              </button>
            </span>
            <input
              className="input input--mono"
              value={u}
              onChange={(e) =>
                set({ uris: value.uris.map((x, j) => (j === i + 1 ? e.target.value : x)) })
              }
              spellCheck={false}
            />
            <Issues issues={issues} field={`${side}.uris.${i + 1}`} />
          </label>
        ))}
        {mode !== 'local' && (
          <div className="span-2">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => set({ uris: [...value.uris, ''] })}
            >
              <Plus size={12} /> failover URI
            </button>
          </div>
        )}

        <div className="field span-2">
          <span className="label">{side === 'src' ? 'Consume from' : 'Publish to'}</span>
          <div className="segmented" role="group">
            {targets.map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={value.target === t}
                onClick={() => set({ target: t })}
              >
                {t === 'original' ? 'original exchange & key' : t}
              </button>
            ))}
          </div>
          <Issues issues={issues} field={`${side}.target`} />
        </div>

        {value.target !== 'original' && (
          <label className="field">
            <span className="field__label">
              <span className="label">{value.target === 'exchange' ? 'Exchange' : 'Queue'}</span>
              {objects.data && <span className="label">{objects.data.length} found</span>}
            </span>
            <input
              className="input input--mono"
              value={value.name}
              onChange={(e) => set({ name: e.target.value })}
              list={listId}
              spellCheck={false}
              placeholder={pickerConn ? 'type or pick…' : 'name on the remote broker'}
            />
            <datalist id={listId}>
              {(objects.data ?? []).map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <Issues issues={issues} field={`${side}.name`} />
          </label>
        )}

        {value.target === 'exchange' && (
          <label className="field">
            <span className="label">
              {side === 'src' ? 'Binding key' : 'Routing key (override)'}
            </span>
            <input
              className="input input--mono"
              value={value.routingKey}
              onChange={(e) => set({ routingKey: e.target.value })}
              placeholder={side === 'src' ? '#' : 'keep original'}
              spellCheck={false}
            />
            <Issues issues={issues} field={`${side}.routingKey`} />
          </label>
        )}

        {value.target !== 'original' && (
          <label className="check span-2">
            <input
              type="checkbox"
              checked={value.predeclared}
              onChange={(e) => set({ predeclared: e.target.checked })}
            />
            Predeclared – use the existing {value.target}, never declare it
          </label>
        )}
      </div>
    </div>
  );
}

/** Field-by-field builder for custom URIs; the URI input below stays the source of truth. */
function UriBuilder({ uri, onChange }: { uri: string; onChange: (u: string) => void }) {
  const parts = useMemo(() => safeParse(uri), [uri]);
  if (!parts) {
    return (
      <div className="span-2 field__hint" style={{ color: 'var(--warn)' }}>
        The URI below cannot be parsed – fix it there or start over with a template.
      </div>
    );
  }
  const update = (patch: Partial<AmqpUriParts>) => onChange(buildAmqpUri({ ...parts, ...patch }));
  const param = (k: string) => parts.params.find(([x]) => x === k)?.[1] ?? '';
  const setParam = (k: string, v: string) =>
    update({
      params: v
        ? [...parts.params.filter(([x]) => x !== k), [k, v]]
        : parts.params.filter(([x]) => x !== k),
    });
  const tls = parts.scheme === 'amqps';

  return (
    <>
      <div className="field">
        <span className="label">Scheme</span>
        <div className="segmented" role="group">
          {(['amqp', 'amqps'] as const).map((s) => (
            <button
              type="button"
              key={s}
              aria-pressed={parts.scheme === s}
              onClick={() =>
                update({
                  scheme: s,
                  port:
                    parts.port === (s === 'amqps' ? 5672 : 5671)
                      ? s === 'amqps'
                        ? 5671
                        : 5672
                      : parts.port,
                })
              }
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="label">Host · port</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            className="input input--mono"
            value={parts.host}
            onChange={(e) => update({ host: e.target.value })}
            placeholder="rabbitmq.example.com"
          />
          <input
            className="input input--mono"
            style={{ width: 90 }}
            value={parts.port ?? ''}
            onChange={(e) => update({ port: e.target.value ? Number(e.target.value) : undefined })}
            placeholder={tls ? '5671' : '5672'}
            inputMode="numeric"
          />
        </div>
      </div>
      <label className="field">
        <span className="label">Username</span>
        <input
          className="input input--mono"
          value={parts.username ?? ''}
          onChange={(e) => update({ username: e.target.value || undefined })}
          autoComplete="off"
        />
      </label>
      <label className="field">
        <span className="label">Password</span>
        <input
          className="input input--mono"
          type="password"
          value={parts.password ?? ''}
          onChange={(e) => update({ password: e.target.value })}
          autoComplete="new-password"
        />
        <span className="field__hint">*** keeps the stored password.</span>
      </label>
      <label className="field span-2">
        <span className="field__label">
          <span className="label">Vhost</span>
          <span className="label">plain name – encoded for you</span>
        </span>
        <input
          className="input input--mono"
          value={parts.vhost ?? '/'}
          onChange={(e) => update({ vhost: e.target.value === '/' ? undefined : e.target.value })}
        />
      </label>
      {tls && (
        <>
          <label className="field">
            <span className="label">Verify peer</span>
            <select
              className="input"
              value={param('verify')}
              onChange={(e) => setParam('verify', e.target.value)}
            >
              <option value="">(broker default)</option>
              <option value="verify_peer">verify_peer</option>
              <option value="verify_none">verify_none – insecure</option>
            </select>
          </label>
          <label className="field">
            <span className="label">SNI host</span>
            <input
              className="input input--mono"
              value={param('server_name_indication')}
              onChange={(e) => setParam('server_name_indication', e.target.value)}
              placeholder={parts.host}
            />
          </label>
          <label className="field span-2">
            <span className="field__label">
              <span className="label">CA certificate</span>
              <span className="label">path on the broker node</span>
            </span>
            <input
              className="input input--mono"
              value={param('cacertfile')}
              onChange={(e) => setParam('cacertfile', e.target.value)}
              placeholder="/etc/rabbitmq/ca.pem"
            />
          </label>
          <label className="field">
            <span className="label">Client cert</span>
            <input
              className="input input--mono"
              value={param('certfile')}
              onChange={(e) => setParam('certfile', e.target.value)}
            />
          </label>
          <label className="field">
            <span className="label">Client key</span>
            <input
              className="input input--mono"
              value={param('keyfile')}
              onChange={(e) => setParam('keyfile', e.target.value)}
            />
          </label>
        </>
      )}
      <label className="field">
        <span className="label">Heartbeat (s)</span>
        <input
          className="input input--mono"
          value={param('heartbeat')}
          onChange={(e) => setParam('heartbeat', e.target.value)}
          placeholder="default"
          inputMode="numeric"
        />
      </label>
      <label className="field">
        <span className="label">Connect timeout (ms)</span>
        <input
          className="input input--mono"
          value={param('connection_timeout')}
          onChange={(e) => setParam('connection_timeout', e.target.value)}
          placeholder="default"
          inputMode="numeric"
        />
      </label>
    </>
  );
}
