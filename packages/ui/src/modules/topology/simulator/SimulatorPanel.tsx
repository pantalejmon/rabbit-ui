import { useMemo } from 'react';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import type { RouteResult } from '@rabbit-ui/core/topology/routing.dto';
import { Badge } from '@platform/ui/Badge';
import { Field } from '@platform/ui/Field';
import { StatusDot } from '@platform/ui/StatusDot';
import { PanelSection, SidePanel } from '../details/SidePanel';
import type { SimulationInput } from './simulation.dto';
import type { JSX } from 'react';

function routingKeyPlaceholder(type: string | undefined): string | undefined {
  if (type === 'topic') {
    return 'order.eu.created';
  }
  return type === 'fanout' ? 'Ignored by fanout exchanges' : undefined;
}

function ResultSummary({ result }: { result: RouteResult }) {
  if (result.unroutable) {
    return <Badge tone="err">Unroutable</Badge>;
  }
  if (result.uncertain.length > 0) {
    return <Badge tone="warn">Incomplete</Badge>;
  }
  return (
    <Badge tone="ok">
      {result.queues.length} {result.queues.length === 1 ? 'queue' : 'queues'}
    </Badge>
  );
}

/** Offline routing simulation: where a message would go. Nothing is published. */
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
  onChange: (input: SimulationInput) => void;
  result: RouteResult | undefined;
  onSelectNode: (id: string) => void;
  onClose: () => void;
}): JSX.Element {
  const exchanges = useMemo(
    () =>
      topology.nodes
        .filter((node) => node.kind === 'exchange' && !node.missing)
        .sort((leftNode, rightNode) => leftNode.name.localeCompare(rightNode.name)),
    [topology],
  );
  const byId = useMemo(() => new Map(topology.nodes.map((node) => [node.id, node])), [topology]);
  const selected = byId.get(input.exchangeId);
  const set = (patch: Partial<SimulationInput>) => onChange({ ...input, ...patch });

  return (
    <SidePanel
      label="Routing simulator"
      header={
        <>
          <h2>Where does this message go?</h2>
          <span className="text-3 small">
            Simulated from the current topology. Nothing is published.
          </span>
        </>
      }
      onClose={onClose}
    >
      <section className="topo__section topo__section--form">
        <Field label="Exchange">
          <select
            className="input input--mono"
            value={input.exchangeId}
            onChange={(event) => set({ exchangeId: event.target.value })}
          >
            <option value="">Choose an exchange</option>
            {exchanges.map((exchange) => (
              <option key={exchange.id} value={exchange.id}>
                {displayName(exchange)} ({exchange.type})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Routing key">
          <input
            className="input input--mono"
            value={input.routingKey}
            onChange={(event) => set({ routingKey: event.target.value })}
            placeholder={routingKeyPlaceholder(selected?.type)}
            autoFocus
          />
        </Field>
        <Field
          label="Headers"
          hint={
            selected?.type === 'headers'
              ? 'Used by this exchange. One key=value per line.'
              : 'One key=value per line.'
          }
          optional
        >
          <textarea
            className="textarea input--mono"
            value={input.headers}
            onChange={(event) => set({ headers: event.target.value })}
            placeholder={'region=eu\npriority=5'}
            rows={3}
          />
        </Field>
        <Field label="CC and BCC keys" optional>
          <input
            className="input input--mono"
            value={input.cc}
            onChange={(event) => set({ cc: event.target.value })}
            placeholder="key.one, key.two"
          />
        </Field>
      </section>

      {result && (
        <>
          <PanelSection title="Result" meta={<ResultSummary result={result} />}>
            <ul className="edge-list">
              {result.queues.map((id) => (
                <li key={id}>
                  <button onClick={() => onSelectNode(id)}>
                    <StatusDot tone="ok" />
                    <span className="edge-list__name">{byId.get(id)?.name}</span>
                    <span className="edge-list__note">{byId.get(id)?.type}</span>
                  </button>
                </li>
              ))}
            </ul>
          </PanelSection>
          <PanelSection title="Trace">
            <ol className="check-list">
              {result.steps.map((step, index) => (
                <li key={index}>
                  <StatusDot tone={step.tone} />
                  <span>
                    {step.message}
                    {step.matches && step.matches.length > 0 && (
                      <ul className="sim-matches">
                        {step.matches.map((match) => (
                          <li key={`${match.binding}\0${match.destination}`}>
                            <span className="mono">{match.binding}</span> to{' '}
                            <span className="mono">{match.destination}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </PanelSection>
        </>
      )}
    </SidePanel>
  );
}
