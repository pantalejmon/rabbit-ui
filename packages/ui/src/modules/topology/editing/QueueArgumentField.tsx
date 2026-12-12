import type { ArgSpec } from '@rabbit-ui/core/topology/queue-arguments.dto';
import type { EditIssue } from '@rabbit-ui/core/topology/object-validation.dto';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { EditIssues } from './EditIssues';
import type { JSX } from 'react';

/** One known queue argument: checkbox, choice, exchange picker or text, with its help. */
export function QueueArgumentField({
  spec,
  value,
  onChange,
  exchanges,
  issues,
}: {
  spec: ArgSpec;
  value: string;
  onChange: (value: string) => void;
  exchanges: TopologyNode[];
  issues: readonly EditIssue[];
}): JSX.Element {
  if (spec.type === 'bool') {
    return (
      <div className="field span-2" title={spec.key}>
        <label className="check">
          <input
            type="checkbox"
            checked={value === 'true'}
            onChange={(event) => onChange(String(event.target.checked))}
          />{' '}
          {spec.label}
        </label>
        <span className="field__hint">{spec.help}</span>
        <EditIssues issues={issues} field={`arguments.${spec.key}`} />
      </div>
    );
  }
  return (
    <label className="field" title={spec.key}>
      <span className="field__label">
        <span>{spec.label}</span>
        {spec.unit && <span className="field__optional">{spec.unit}</span>}
      </span>
      {spec.type === 'enum' ? (
        <select className="input" value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Default</option>
          {spec.options?.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      ) : spec.key === 'x-dead-letter-exchange' ? (
        <select
          className="input input--mono"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">None</option>
          {exchanges
            .filter((exchange) => exchange.name && !exchange.missing)
            .map((exchange) => (
              <option key={exchange.id}>{exchange.name}</option>
            ))}
        </select>
      ) : (
        <input
          className="input input--mono"
          value={value}
          inputMode={spec.type === 'int' ? 'numeric' : undefined}
          onChange={(event) => onChange(event.target.value)}
          placeholder={spec.type === 'duration' ? '7D' : undefined}
        />
      )}
      <span className="field__hint">{spec.help}</span>
      <EditIssues issues={issues} field={`arguments.${spec.key}`} />
    </label>
  );
}
