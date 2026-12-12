import { Link } from 'wouter';
import { Lock, Pencil, Trash2 } from 'lucide-react';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { EnvironmentBadge } from '@platform/connections/EnvironmentBadge';
import { envColor } from '@platform/connections/environment.logic';
import { DEFAULT_SECTION, sectionHref } from '@platform/shell/navigation.logic';
import { Badge } from '@platform/ui/Badge';
import type { JSX } from 'react';

const SOURCE_LABEL: Record<ConnectionSummary['source'], string> = {
  config: 'Config file',
  user: 'Added here',
  kubernetes: 'Kubernetes',
};

export function ConnectionsTable({
  connections,
  canEdit,
  onEdit,
  onRemove,
}: {
  connections: ConnectionSummary[];
  canEdit: boolean;
  onEdit: (connection: ConnectionSummary) => void;
  onRemove: (connection: ConnectionSummary) => void;
}): JSX.Element {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Environment</th>
            <th>Management URL</th>
            <th>User</th>
            <th>Source</th>
            <th className="r">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {connections.map((connection) => (
            <tr key={connection.id}>
              <td>
                <Link href={sectionHref(connection.id, DEFAULT_SECTION)} className="cell-primary">
                  <span
                    className="env-dot"
                    style={{ background: envColor(connection.environment, connection.color) }}
                    aria-hidden
                  />
                  {connection.name}
                </Link>
              </td>
              <td>
                <span className="badge-row">
                  <EnvironmentBadge connection={connection} />
                  {connection.readOnly && (
                    <Badge tone="warn">
                      <Lock size={12} /> Read-only
                    </Badge>
                  )}
                </span>
              </td>
              <td className="mono text-2">{connection.managementUrl}</td>
              <td className="mono text-2">
                {connection.auth.type === 'basic'
                  ? connection.auth.username
                  : connection.auth.type === 'bearer'
                    ? 'OAuth 2 token'
                    : '—'}
              </td>
              <td className="text-2">{SOURCE_LABEL[connection.source]}</td>
              <td className="r nowrap">
                {connection.source === 'user' && canEdit && (
                  <>
                    <button
                      className="btn btn--ghost btn--icon btn--sm"
                      aria-label={`Edit ${connection.name}`}
                      title="Edit"
                      onClick={() => onEdit(connection)}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="btn btn--ghost btn--icon btn--sm"
                      aria-label={`Remove ${connection.name}`}
                      title="Remove"
                      onClick={() => onRemove(connection)}
                    >
                      <Trash2 />
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
