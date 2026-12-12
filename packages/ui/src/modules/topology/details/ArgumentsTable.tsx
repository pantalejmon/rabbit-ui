import type { Arguments } from '@rabbit-ui/core/management/resources.dto';
import { PanelSection } from './SidePanel';
import type { JSX } from 'react';

const formatValue = (value: unknown): string =>
  typeof value === 'object' ? JSON.stringify(value) : String(value);

/** Key/value table; keys also set as an argument on the object are marked as overridden. */
export function ArgumentsTable({
  title,
  args,
  meta,
  shadowedBy,
}: {
  title: string;
  args: Arguments;
  meta?: string;
  shadowedBy?: Arguments;
}): JSX.Element | null {
  const entries = Object.entries(args);
  if (entries.length === 0) {
    return null;
  }
  // queue and exchange arguments win over policy keys
  const shadowed = (key: string) =>
    shadowedBy ? `x-${key}` in shadowedBy || key in shadowedBy : false;
  return (
    <PanelSection title={title} meta={meta}>
      <table className="kv-table">
        <tbody>
          {entries.map(([key, value]) => (
            <tr
              key={key}
              className={shadowed(key) ? 'is-shadowed' : undefined}
              title={shadowed(key) ? 'Overridden by an argument on the object' : undefined}
            >
              <th scope="row">{key}</th>
              <td>
                {formatValue(value)}
                {shadowed(key) && <span className="kv-table__note">Overridden</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PanelSection>
  );
}
