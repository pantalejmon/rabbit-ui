import { Link } from 'wouter';
import { Lock, Pencil, Trash2 } from 'lucide-react';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { EnvironmentBadge } from '@platform/connections/EnvironmentBadge';
import { envColor } from '@platform/connections/environment.logic';
import { DEFAULT_SECTION, sectionHref } from '@platform/shell/navigation.logic';
import { Badge } from '@platform/ui/Badge';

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
  onEdit: (c: ConnectionSummary) => void;
  onRemove: (c: ConnectionSummary) => void;
}) {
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
          {connections.map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={sectionHref(c.id, DEFAULT_SECTION)} className="cell-primary">
                  <span
                    className="env-dot"
                    style={{ background: envColor(c.environment, c.color) }}
                    aria-hidden
                  />
                  {c.name}
                </Link>
              </td>
              <td>
                <span className="badge-row">
                  <EnvironmentBadge connection={c} />
                  {c.readOnly && (
                    <Badge tone="warn">
                      <Lock size={12} /> Read-only
                    </Badge>
                  )}
                </span>
              </td>
              <td className="mono text-2">{c.managementUrl}</td>
              <td className="mono text-2">
                {c.auth.type === 'basic'
                  ? c.auth.username
                  : c.auth.type === 'bearer'
                    ? 'OAuth 2 token'
                    : '—'}
              </td>
              <td className="text-2">{SOURCE_LABEL[c.source]}</td>
              <td className="r nowrap">
                {c.source === 'user' && canEdit && (
                  <>
                    <button
                      className="btn btn--ghost btn--icon btn--sm"
                      aria-label={`Edit ${c.name}`}
                      title="Edit"
                      onClick={() => onEdit(c)}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="btn btn--ghost btn--icon btn--sm"
                      aria-label={`Remove ${c.name}`}
                      title="Remove"
                      onClick={() => onRemove(c)}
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
