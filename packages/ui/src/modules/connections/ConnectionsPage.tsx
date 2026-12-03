import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'wouter';
import { Plus } from 'lucide-react';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract';
import { problemText } from '@platform/api/http';
import { connectionsApi } from '@platform/connections/connections.api';
import { useConnections, useMeta } from '@platform/connections/queries';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Notice } from '@platform/ui/Notice';
import { PageHeader } from '@platform/ui/PageHeader';
import { Panel } from '@platform/ui/Panel';
import { ConnectionDrawer } from './ConnectionDrawer';
import { ConnectionsTable } from './ConnectionsTable';

export function ConnectionsPage() {
  const [search, setSearch] = useSearchParams();
  const queryClient = useQueryClient();
  const connections = useConnections();
  const meta = useMeta();
  const [editing, setEditing] = useState<ConnectionSummary | 'new' | null>(
    search.get('new') ? 'new' : null,
  );
  const [removing, setRemoving] = useState<ConnectionSummary | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => connectionsApi.remove(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['connections'] });
      setRemoving(null);
    },
  });

  const closeDrawer = () => {
    setEditing(null);
    setSearch((params) => {
      params.delete('new');
      return params;
    });
  };
  const canEdit = meta.data?.allowConnectionEdit ?? false;
  const list = connections.data ?? [];
  const newButton = (
    <button
      className="btn btn--primary"
      disabled={!canEdit}
      onClick={() => setEditing('new')}
      title={canEdit ? undefined : 'Adding connections is disabled on this server'}
    >
      <Plus /> New connection
    </button>
  );

  return (
    <div className="page">
      <PageHeader
        title="Connections"
        description="RabbitMQ brokers this rabbit-ui server can reach."
        actions={newButton}
      />

      {meta.data && !meta.data.persistentConnections && canEdit && (
        <Notice tone="warn" title="Connections added here are kept in memory only">
          Set <code>server.dataDir</code> to keep them across restarts, or define them in the config
          file.
        </Notice>
      )}

      {connections.isSuccess && list.length === 0 ? (
        <EmptyState canEdit={canEdit} action={newButton} />
      ) : (
        <Panel title="Brokers" meta={list.length} flush>
          <ConnectionsTable
            connections={list}
            canEdit={canEdit}
            onEdit={setEditing}
            onRemove={setRemoving}
          />
        </Panel>
      )}

      {editing && (
        <ConnectionDrawer
          existing={editing === 'new' ? undefined : editing}
          onClose={closeDrawer}
        />
      )}
      {removing && (
        <ConfirmDialog
          options={{
            title: `Remove ${removing.name}?`,
            body: (
              <p>The connection is removed from rabbit-ui only. Nothing changes on the broker.</p>
            ),
            confirmLabel: 'Remove connection',
            danger: true,
          }}
          busy={remove.isPending}
          error={remove.isError ? problemText(remove.error) : undefined}
          onConfirm={() => remove.mutate(removing.id)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

const CONFIG_EXAMPLE = `connections:
  - name: Production EU
    managementUrl: https://rabbitmq.example.com
    username: monitoring
    password: \${RABBITMQ_PASSWORD}
    environment: prod`;

function EmptyState({ canEdit, action }: { canEdit: boolean; action: React.ReactNode }) {
  return (
    <div className="panel">
      <div className="empty">
        <h2>Connect to a RabbitMQ broker</h2>
        <p>
          {canEdit ? 'Add a connection here, or define' : 'Define'} it in the config file so
          everyone using this server can reach it.
        </p>
        <pre className="code-block">{CONFIG_EXAMPLE}</pre>
        {canEdit && action}
      </div>
    </div>
  );
}
