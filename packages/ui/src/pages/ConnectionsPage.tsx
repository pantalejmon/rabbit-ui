import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'wouter';
import { Lock, Pencil, Plug, Plus, Trash2 } from 'lucide-react';
import type {
  ConnectionInput,
  ConnectionSummary,
  EnvironmentTag,
  TestConnectionResult,
} from '@rabbit-ui/core';
import { api, problemOf } from '../lib/api';
import { envColor, ENVIRONMENTS } from '../lib/env';
import { Drawer } from '../components/Drawer';
import { Led, Notice, Panel, ProblemNotice, Tag } from '../components/primitives';
import { CapabilityList } from './OverviewPage';

export function ConnectionsPage() {
  const [search, setSearch] = useSearchParams();
  const qc = useQueryClient();
  const connections = useQuery({ queryKey: ['connections'], queryFn: api.connections });
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: Infinity });
  const [editing, setEditing] = useState<ConnectionSummary | 'new' | null>(
    search.get('new') ? 'new' : null,
  );
  const remove = useMutation({
    mutationFn: api.deleteConnection,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['connections'] }),
  });

  const close = () => {
    setEditing(null);
    setSearch((p) => {
      p.delete('new');
      return p;
    });
  };
  const canEdit = meta.data?.allowConnectionEdit ?? false;
  const list = connections.data ?? [];

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="page-header__crumbs">
            <b>workspace</b> / connections
          </div>
          <h1 className="page-header__title">
            Connections <small>{list.length} configured</small>
          </h1>
        </div>
        <div className="page-header__actions">
          <button
            className="btn btn--primary"
            disabled={!canEdit}
            onClick={() => setEditing('new')}
          >
            <Plus size={14} /> New connection
          </button>
        </div>
      </header>

      {meta.data && !meta.data.persistentConnections && canEdit && (
        <Notice tone="warn" title="Connections added here are kept in memory only">
          <span className="muted">
            Set <code>server.dataDir</code> to persist them, or define connections in the config
            file.
          </span>
        </Notice>
      )}

      {connections.isSuccess && list.length === 0 ? (
        <EmptyState canEdit={canEdit} onAdd={() => setEditing('new')} />
      ) : (
        <Panel index="01" title="Brokers" meta={`${list.length} total`} flush>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Environment</th>
                  <th>Management URL</th>
                  <th>Auth</th>
                  <th>Source</th>
                  <th className="r" />
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/c/${c.id}/overview`} className="cell-name">
                        <span className="led" style={{ color: envColor(c.environment, c.color) }} />
                        <span style={{ fontFamily: 'var(--font-sans)', fontWeight: 500 }}>
                          {c.name}
                        </span>
                        <span className="faint">{c.id}</span>
                      </Link>
                    </td>
                    <td>
                      <Tag
                        className="env-tag"
                        style={
                          { '--env-color': envColor(c.environment, c.color) } as React.CSSProperties
                        }
                      >
                        {c.environment}
                      </Tag>
                      {c.readOnly && (
                        <Tag tone="warn" className="" style={{ marginLeft: 6 }}>
                          <Lock size={9} /> ro
                        </Tag>
                      )}
                    </td>
                    <td className="mono muted">{c.managementUrl}</td>
                    <td className="mono muted">
                      {c.auth.type === 'basic' ? c.auth.username : c.auth.type}
                    </td>
                    <td>
                      <Tag plain>{c.source}</Tag>
                    </td>
                    <td className="r">
                      {c.source === 'user' && canEdit && (
                        <>
                          <button
                            className="btn btn--ghost btn--icon btn--sm"
                            aria-label={`Edit ${c.name}`}
                            onClick={() => setEditing(c)}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            className="btn btn--ghost btn--icon btn--sm btn--danger"
                            aria-label={`Remove ${c.name}`}
                            onClick={() =>
                              confirm(`Remove connection "${c.name}"?`) && remove.mutate(c.id)
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {editing && (
        <ConnectionDrawer existing={editing === 'new' ? undefined : editing} onClose={close} />
      )}
    </div>
  );
}

function EmptyState({ canEdit, onAdd }: { canEdit: boolean; onAdd: () => void }) {
  return (
    <div className="panel">
      <div className="empty">
        <span className="label">no brokers configured</span>
        <h2>Connect rabbit-ui to a RabbitMQ management API</h2>
        <p className="muted" style={{ maxWidth: 620 }}>
          Add a connection here{canEdit ? '' : ' (disabled on this server)'}, or define it in the
          config file so it is available to everyone using this server.
        </p>
        <pre className="code-block">
          <span className="k">connections</span>:{'\n'}
          {'  '}- <span className="k">name</span>: Production EU{'\n'}
          {'    '}
          <span className="k">managementUrl</span>: https://rabbitmq.example.com{'\n'}
          {'    '}
          <span className="k">username</span>: monitoring{'\n'}
          {'    '}
          <span className="k">password</span>: ${'{'}RABBITMQ_PASSWORD{'}'}
          {'\n'}
          {'    '}
          <span className="k">environment</span>: prod
        </pre>
        {canEdit && (
          <button className="btn btn--primary" onClick={onAdd}>
            <Plus size={14} /> New connection
          </button>
        )}
      </div>
    </div>
  );
}

type AuthType = 'basic' | 'bearer' | 'none';

function ConnectionDrawer({
  existing,
  onClose,
}: {
  existing: ConnectionSummary | undefined;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(existing?.name ?? '');
  const [url, setUrl] = useState(existing?.managementUrl ?? 'http://localhost:15672');
  const [amqpUrl, setAmqpUrl] = useState(existing?.amqpUrl ?? '');
  const [env, setEnv] = useState<EnvironmentTag>(existing?.environment ?? 'dev');
  const [readOnly, setReadOnly] = useState(existing?.readOnly ?? false);
  const [authType, setAuthType] = useState<AuthType>(existing?.auth.type ?? 'basic');
  const [username, setUsername] = useState(
    existing?.auth.type === 'basic' ? existing.auth.username : '',
  );
  const [secret, setSecret] = useState('');
  const [insecure, setInsecure] = useState(existing?.tls?.insecureSkipVerify ?? false);
  const [caFile, setCaFile] = useState(existing?.tls?.caFile ?? '');
  const [test, setTest] = useState<TestConnectionResult | null>(null);

  const input = (): ConnectionInput => {
    const auth: ConnectionInput['auth'] =
      authType === 'basic'
        ? { type: 'basic', username, ...(secret ? { password: secret } : {}) }
        : authType === 'bearer'
          ? { type: 'bearer', ...(secret ? { token: secret } : {}) }
          : { type: 'none' };
    const tls =
      insecure || caFile
        ? { insecureSkipVerify: insecure, ...(caFile ? { caFile } : {}) }
        : undefined;
    return {
      ...(existing ? { id: existing.id } : {}),
      name,
      managementUrl: url,
      ...(amqpUrl ? { amqpUrl } : {}),
      environment: env,
      readOnly,
      auth,
      ...(tls ? { tls } : {}),
    };
  };

  const testM = useMutation({ mutationFn: () => api.testConnection(input()), onSuccess: setTest });
  const save = useMutation({
    mutationFn: () =>
      existing ? api.updateConnection(existing.id, input()) : api.createConnection(input()),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['connections'] });
      onClose();
    },
  });

  return (
    <Drawer
      eyebrow={existing ? 'EDIT' : 'NEW'}
      title={existing ? existing.name : 'New connection'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={() => testM.mutate()} disabled={testM.isPending || !url}>
            <Plug size={13} /> {testM.isPending ? 'Testing…' : 'Test connection'}
          </button>
          <span style={{ flex: 1 }} />
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            onClick={() => save.mutate()}
            disabled={save.isPending || !name || !url}
          >
            {existing ? 'Save changes' : 'Add connection'}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="form-section">
          <span className="label">01 · Identity</span>
          <div className="form-grid">
            <Field label="Name" className="span-2">
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Production EU"
                autoFocus
              />
            </Field>
            <Field
              label="Environment"
              hint="Colours the UI so production is never mistaken for staging."
              className="span-2"
            >
              <div className="segmented" role="group" aria-label="Environment">
                {ENVIRONMENTS.map((e) => (
                  <button
                    type="button"
                    key={e}
                    aria-pressed={env === e}
                    onClick={() => setEnv(e)}
                    style={{ '--seg-color': envColor(e) } as React.CSSProperties}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </Field>
          </div>
        </div>

        <div className="form-section">
          <span className="label">02 · Endpoint</span>
          <div className="form-grid">
            <Field
              label="Management URL"
              hint="HTTP(S) address of rabbitmq_management, usually port 15672."
              className="span-2"
            >
              <input
                className="input input--mono"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://rabbitmq.example.com"
              />
            </Field>
            <Field
              label="AMQP URL"
              optional
              hint="Needed later for stream reading, live tail and shovel checks."
              className="span-2"
            >
              <input
                className="input input--mono"
                value={amqpUrl}
                onChange={(e) => setAmqpUrl(e.target.value)}
                placeholder="amqps://rabbitmq.example.com:5671"
              />
            </Field>
          </div>
        </div>

        <div className="form-section">
          <span className="label">03 · Authentication</span>
          <div className="segmented" role="group" aria-label="Authentication type">
            {(['basic', 'bearer', 'none'] as const).map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={authType === t}
                onClick={() => setAuthType(t)}
              >
                {t === 'basic' ? 'username / password' : t === 'bearer' ? 'oauth2 token' : 'none'}
              </button>
            ))}
          </div>
          {authType !== 'none' && (
            <div className="form-grid">
              {authType === 'basic' && (
                <Field label="Username">
                  <input
                    className="input input--mono"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="off"
                  />
                </Field>
              )}
              <Field
                label={authType === 'basic' ? 'Password' : 'Access token'}
                hint={existing ? 'Leave empty to keep the stored secret.' : undefined}
                className={authType === 'bearer' ? 'span-2' : undefined}
              >
                <input
                  className="input input--mono"
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  autoComplete="new-password"
                  placeholder={existing ? '••••••••' : ''}
                />
              </Field>
            </div>
          )}
        </div>

        <div className="form-section">
          <span className="label">04 · TLS & safety</span>
          <Field
            label="CA certificate file"
            optional
            hint="Path on the rabbit-ui server, PEM format."
          >
            <input
              className="input input--mono"
              value={caFile}
              onChange={(e) => setCaFile(e.target.value)}
              placeholder="/etc/ssl/rabbitmq-ca.pem"
            />
          </Field>
          <label className="check">
            <input
              type="checkbox"
              checked={insecure}
              onChange={(e) => setInsecure(e.target.checked)}
            />
            Skip certificate verification <Tag tone="warn">dev only</Tag>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={readOnly}
              onChange={(e) => setReadOnly(e.target.checked)}
            />
            Read-only – block every write operation for this connection
          </label>
        </div>

        <button type="submit" hidden />
      </form>

      {save.isError && <ProblemNotice title="Could not save" problem={problemOf(save.error)} />}
      {testM.isError && <ProblemNotice title="Test failed" problem={problemOf(testM.error)} />}
      {test && <TestResult result={test} />}
    </Drawer>
  );
}

function TestResult({ result }: { result: TestConnectionResult }) {
  if (!result.ok)
    return (
      <ProblemNotice
        title={`Connection failed · ${result.latencyMs} ms`}
        problem={result.problem}
      />
    );
  const c = result.capabilities;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <Notice tone="ok" title={`Connected · ${result.latencyMs} ms`}>
        <span className="mono" style={{ fontSize: 'var(--fs-xs)' }}>
          {c.broker.product} {c.broker.version} · {c.broker.clusterName} · {c.user.name} [
          {c.user.tags.join(', ')}]
        </span>
      </Notice>
      <Panel title="What this user can do" meta={<Led tone="ok" />} flush>
        <CapabilityList caps={c} />
      </Panel>
    </div>
  );
}

function Field({
  label,
  hint,
  optional,
  className,
  children,
}: {
  label: string;
  hint?: string | undefined;
  optional?: boolean;
  className?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <label className={`field ${className ?? ''}`}>
      <span className="field__label">
        <span className="label">{label}</span>
        {optional && <span className="label">optional</span>}
      </span>
      {children}
      {hint && <span className="field__hint">{hint}</span>}
    </label>
  );
}
