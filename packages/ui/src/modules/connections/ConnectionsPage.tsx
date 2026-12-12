import { problemText } from '@platform/api/http.util';
import { connectionsApi } from '@platform/connections/connections.api';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Notice } from '@platform/ui/Notice';
import { PageHeader } from '@platform/ui/PageHeader';
import { Panel } from '@platform/ui/Panel';
import type { AppMeta, ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { Role } from '@rabbit-ui/core/platform/access.dto';
import { ACTION_ROLE, allows } from '@rabbit-ui/core/platform/access.logic';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'wouter';
import { useSession } from '@platform/auth/useSession';
import { useConnections } from '@platform/connections/useConnections';
import { useMeta } from '@platform/connections/useMeta';
import { ConnectionDrawer } from './ConnectionDrawer';
import { ConnectionsTable } from './ConnectionsTable';
import { useConnectionsTransfer } from './ConnectionsTransfer';
import { DiscoveryNotices } from './DiscoveryNotices';
import type { JSX } from 'react';

export function ConnectionsPage(): JSX.Element {
  const [search, setSearch] = useSearchParams();
  const queryClient = useQueryClient();
  const connections = useConnections();
  const meta = useMeta();
  const session = useSession();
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
  const blocked = editBlockedBy(meta.data, session.data?.role);
  const canEdit = meta.data !== undefined && blocked === undefined;
  const list = connections.data ?? [];
  const mayManage =
    session.data?.role === undefined || allows(session.data.role, 'connection.edit');
  const transfer = useConnectionsTransfer(canEdit);
  const newButton = (
    <button
      className="btn btn--primary"
      disabled={!canEdit}
      onClick={() => setEditing('new')}
      title={blocked}
    >
      <Plus /> New connection
    </button>
  );

  return (
    <div className="page">
      <PageHeader
        title="Connections"
        description="RabbitMQ brokers this rabbit-ui server can reach."
        actions={
          <>
            {mayManage && transfer.buttons}
            {newButton}
          </>
        }
      />
      {transfer.notice}
      <StorageNotices meta={meta.data} desktop={session.data?.mode === 'desktop'} />
      <DiscoveryNotices />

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

/** States of the saved connections the user must know about (docs/desktop.md#saved-connections). */
function StorageNotices({ meta, desktop }: { meta: AppMeta | undefined; desktop: boolean }) {
  return (
    <>
      {meta?.unreadableConnectionsFile && (
        <Notice tone="err" title="Saved connections could not be read">
          They were encrypted with another keychain or the file is damaged. rabbit-ui moved it to{' '}
          <code>{meta.unreadableConnectionsFile}</code> in its data directory and started without
          them; import an export file or add the connections again.
        </Notice>
      )}
      {desktop && meta?.secretStorage === 'file' && (
        <Notice tone="warn" title="Saved passwords are not encrypted">
          No keychain is available, so they are kept in a file only your user can read. On Linux,
          install and unlock GNOME Keyring or KWallet, then restart rabbit-ui.
        </Notice>
      )}
    </>
  );
}

/** Why connections cannot be added or changed here, if they cannot. */
function editBlockedBy(meta: AppMeta | undefined, role: Role | undefined): string | undefined {
  if (role !== undefined && !allows(role, 'connection.edit')) {
    return `Your role is ${role}; managing connections needs ${ACTION_ROLE['connection.edit']}`;
  }
  if (meta && !meta.allowConnectionEdit) {
    return 'Adding connections is disabled on this server';
  }
  return undefined;
}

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
