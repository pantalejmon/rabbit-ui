import { useMemo } from 'react';
import { FlaskConical, X } from 'lucide-react';
import {
  displayName,
  simulateRoute,
  type HeaderValue,
  type RouteResult,
  type Topology,
} from '@rabbit-ui/core';
import { Led, Tag } from '../../components/primitives';

export interface SimulationInput {
  exchangeId: string;
  routingKey: string;
  headers: string;
  cc: string;
}

/** `key=value` per line; numbers and booleans are typed. */
export function parseHeaders(text: string): Record<string, HeaderValue> {
  const out: Record<string, HeaderValue> = {};
  for (const line of text.split('\n')) {
    const m = /^\s*([^=:\s]+)\s*[=:]\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const v = m[2]!;
    out[m[1]!] =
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

export function runSimulation(topology: Topology, input: SimulationInput): RouteResult | undefined {
  if (!input.exchangeId) return undefined;
  const cc = input.cc
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return simulateRoute(topology, {
    exchangeId: input.exchangeId,
    routingKey: input.routingKey,
    headers: parseHeaders(input.headers),
    cc,
  });
}

export function SimulatorPanel({
  topology,
  input,
  onChange,
  result,
  onSelectNode,
  onClose,
}: {
  topology: Topology;
  input: SimulationInput;
  onChange: (i: SimulationInput) => void;
  result: RouteResult | undefined;
  onSelectNode: (id: string) => void;
  onClose: () => void;
}) {
  const exchanges = useMemo(
    () =>
      topology.nodes
        .filter((n) => n.kind === 'exchange' && !n.missing)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [topology],
  );
  const byId = useMemo(() => new Map(topology.nodes.map((n) => [n.id, n])), [topology]);
  const selected = byId.get(input.exchangeId);
  const isHeaders = selected?.type === 'headers';
  const set = (patch: Partial<SimulationInput>) => onChange({ ...input, ...patch });

  return (
    <aside className="topo__panel" aria-label="Routing simulator">
      <header className="topo__panel-head">
        <div className="topo__panel-title">
          <div className="chips">
            <Tag tone="accent">
              <FlaskConical size={10} /> simulator
            </Tag>
            <Tag plain>offline – nothing is published</Tag>
          </div>
          <h2>Where does this message go?</h2>
        </div>
        <button
          className="btn btn--ghost btn--icon btn--sm"
          onClick={onClose}
          aria-label="Close simulator"
        >
          <X size={14} />
        </button>
      </header>
      <div className="topo__panel-body">
        <section
          className="topo__section"
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
        >
          <label className="field">
            <span className="label">Exchange</span>
            <select
              className="input input--mono"
              value={input.exchangeId}
              onChange={(e) => set({ exchangeId: e.target.value })}
            >
              <option value="">choose…</option>
              {exchanges.map((x) => (
                <option key={x.id} value={x.id}>
                  {displayName(x)} · {x.type}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="label">Routing key</span>
            <input
              className="input input--mono"
              value={input.routingKey}
              onChange={(e) => set({ routingKey: e.target.value })}
              placeholder={
                selected?.type === 'topic'
                  ? 'order.eu.created'
                  : selected?.type === 'fanout'
                    ? '(ignored by fanout)'
                    : ''
              }
              autoFocus
            />
          </label>
          <label className="field">
            <span className="field__label">
              <span className="label">Headers</span>
              <span className="label">
                {isHeaders ? 'used by this exchange' : 'key=value per line'}
              </span>
            </span>
            <textarea
              className="textarea"
              value={input.headers}
              onChange={(e) => set({ headers: e.target.value })}
              placeholder={'region=eu\npriority=5'}
              rows={3}
            />
          </label>
          <label className="field">
            <span className="field__label">
              <span className="label">CC / BCC keys</span>
              <span className="label">optional</span>
            </span>
            <input
              className="input input--mono"
              value={input.cc}
              onChange={(e) => set({ cc: e.target.value })}
              placeholder="key.one, key.two"
            />
          </label>
        </section>

        {result && (
          <>
            <section className="topo__section">
              <div className="label">
                <span>Result</span>
                <span>
                  {result.unroutable ? (
                    <span style={{ color: 'var(--err)' }}>unroutable</span>
                  ) : result.uncertain.length ? (
                    <span style={{ color: 'var(--warn)' }}>incomplete</span>
                  ) : (
                    <span style={{ color: 'var(--ok)' }}>
                      {result.queues.length} queue{result.queues.length === 1 ? '' : 's'}
                    </span>
                  )}
                </span>
              </div>
              <div className="edge-list">
                {result.queues.map((id) => (
                  <button key={id} onClick={() => onSelectNode(id)}>
                    <Led tone="accent" />
                    <span className="nm">{byId.get(id)?.name}</span>
                    <span className="rk">{byId.get(id)?.type}</span>
                  </button>
                ))}
              </div>
            </section>
            <section className="topo__section">
              <div className="label">
                <span>Trace</span>
              </div>
              <div className="sim-steps">
                {result.steps.map((s, i) => (
                  <div key={i}>
                    <Led tone={s.tone} />
                    <span>{s.message}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
