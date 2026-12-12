import { useState } from 'react';
import { Copy } from 'lucide-react';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { COMMAND_FORMAT_LABEL, shovelCommand } from './shovel-commands.logic';
import type { CommandFormat } from './shovel-commands.dto';
import type { JSX } from 'react';

const FORMATS: readonly CommandFormat[] = ['json', 'rabbitmqctl', 'curl'];

export function DefinitionPreview({
  name,
  vhost,
  value,
  connection,
}: {
  name: string;
  vhost: string;
  value: Record<string, unknown>;
  connection: ConnectionSummary | undefined;
}): JSX.Element {
  const [format, setFormat] = useState<CommandFormat>('json');
  const text = shovelCommand(format, name || '<name>', vhost, value, connection);
  return (
    <section className="side-section">
      <header className="side-section__header">
        <h3>Definition</h3>
        <div className="segmented" role="group" aria-label="Format">
          {FORMATS.map((commandFormat) => (
            <button
              key={commandFormat}
              aria-pressed={format === commandFormat}
              onClick={() => setFormat(commandFormat)}
            >
              {COMMAND_FORMAT_LABEL[commandFormat]}
            </button>
          ))}
        </div>
      </header>
      <div className="code-wrap">
        <pre className="code-block">{text}</pre>
        <button
          className="btn btn--ghost btn--icon btn--sm code-copy"
          onClick={() => void navigator.clipboard?.writeText(text)}
          aria-label="Copy to clipboard"
          title="Copy"
        >
          <Copy />
        </button>
      </div>
      {text.includes('***') && (
        <p className="field__hint">
          Passwords are shown as ***; rabbit-ui never sends them to the browser.
        </p>
      )}
    </section>
  );
}
