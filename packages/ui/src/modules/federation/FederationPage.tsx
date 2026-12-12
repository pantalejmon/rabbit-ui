import { problemOf, problemText } from '@platform/api/http.util';
import { useManagedObjects } from '@platform/connections/useManagedObjects';
import { useWriteAccess } from '@platform/connections/useWriteAccess';
import { useCurrent } from '@platform/shell/useCurrent';
import { Notice } from '@platform/ui/Notice';
import { PageHeader } from '@platform/ui/PageHeader';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import type { UpstreamRow, UpstreamSetRow } from '@rabbit-ui/core/federation/overview.dto';
import { managedKey } from '@rabbit-ui/core/kubernetes/topology-operator.logic';
import type { FederationLink } from '@rabbit-ui/core/management/resources.dto';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useCapabilities } from '@platform/connections/useCapabilities';
import { useConnections } from '@platform/connections/useConnections';
import { usePoll } from '@platform/shell/usePoll';
import { federationApi, federationQueryKey } from './federation.api';
import './federation.css';
import { LinksTable, UpstreamSetsTable, UpstreamsTable } from './FederationTables';
import { UpstreamEditor } from './UpstreamEditor';
import { UpstreamSetEditor } from './UpstreamSetEditor';
import type { JSX } from 'react';

type EditorState =
  { kind: 'upstream'; row?: UpstreamRow } | { kind: 'set'; row?: UpstreamSetRow } | null;

const inVhost = (vhost: string | undefined) => (row: { vhost: string }) =>
  vhost === undefined || row.vhost === vhost;

export function FederationPage({ connId }: { connId: string }): JSX.Element {
  const poll = usePoll();
  const { vhost } = useCurrent();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: federationQueryKey(connId),
    queryFn: () => federationApi.list(connId),
    refetchInterval: poll,
    retry: false,
  });
  const connections = useConnections();
  const caps = useCapabilities(connId);
  const access = useWriteAccess(connId, 'federation.upstream.save');
  const connection = connections.data?.find((connection) => connection.id === connId);
  const managed = useManagedObjects(connId);
  const managedOf = (row: UpstreamRow) =>
    managed.get(managedKey('federation-upstream', row.vhost, row.name));
  const pluginMissing = caps.data?.features.federation.status === 'unavailable';
  const readOnly = !access.writable;
  const [editor, setEditor] = useState<EditorState>(null);

  const restart = useMutation({
    mutationFn: (link: FederationLink) => federationApi.restartLink(connId, link),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: federationQueryKey(connId) }),
  });

  const upstreams = (list.data?.upstreams ?? []).filter(inVhost(vhost));
  const sets = (list.data?.sets ?? []).filter(inVhost(vhost));
  const links = (list.data?.links ?? []).filter(inVhost(vhost));
  const failing = links.filter((link) => link.status === 'error').length;
  const upstreamsByVhost = (vhostName: string) =>
    (list.data?.upstreams ?? [])
      .filter((upstreamRow) => upstreamRow.vhost === vhostName)
      .map((upstreamRow) => upstreamRow.name);
  const canCreate = !readOnly && list.data?.definitionsAvailable === true;

  return (
    <div className="page">
      <PageHeader
        title="Federation"
        description={`${upstreams.length} ${upstreams.length === 1 ? 'upstream' : 'upstreams'}, ${links.length} ${links.length === 1 ? 'link' : 'links'}${failing ? `, ${failing} failing` : ''}. Federation copies messages from exchanges and queues of other brokers into this one, as policies ask.`}
        actions={
          <>
            <button
              className="btn"
              onClick={() => setEditor({ kind: 'set' })}
              disabled={!canCreate}
              title={access.reason}
            >
              <Plus /> New set
            </button>
            <button
              className="btn btn--primary"
              onClick={() => setEditor({ kind: 'upstream' })}
              disabled={!canCreate}
              title={access.reason}
            >
              <Plus /> New upstream
            </button>
          </>
        }
      />

      {pluginMissing && (
        <Notice tone="warn" title="Federation is not enabled on this broker">
          {caps.data?.features.federation.note}
        </Notice>
      )}
      {list.data?.notes.map((note) => (
        <Notice key={note} tone="warn" title={note} />
      ))}
      {list.isError && (
        <ProblemNotice title="Cannot load federation" problem={problemOf(list.error)} />
      )}
      {restart.isError && (
        <Notice tone="err" title="Cannot restart the link">
          {problemText(restart.error)}
        </Notice>
      )}

      <section className="panel">
        <header className="panel__header">
          <h2 className="panel__title">Upstreams</h2>
        </header>
        {list.isSuccess && upstreams.length === 0 ? (
          <p className="panel__empty">
            No upstreams yet. An upstream names another broker to federate from.
          </p>
        ) : (
          <UpstreamsTable
            rows={upstreams}
            connections={connections.data ?? []}
            onOpen={(row) => setEditor({ kind: 'upstream', row })}
            managedOf={managedOf}
          />
        )}
      </section>

      {sets.length > 0 && (
        <section className="panel">
          <header className="panel__header">
            <h2 className="panel__title">Upstream sets</h2>
          </header>
          <UpstreamSetsTable rows={sets} onOpen={(row) => setEditor({ kind: 'set', row })} />
        </section>
      )}

      <section className="panel">
        <header className="panel__header">
          <h2 className="panel__title">Links</h2>
        </header>
        {list.isSuccess && links.length === 0 ? (
          <p className="panel__empty">
            {list.data.linksAvailable
              ? 'No links. A link starts for each exchange or queue a federation policy matches.'
              : 'Link status is not available.'}
          </p>
        ) : (
          <LinksTable
            links={links}
            readOnly={readOnly}
            onRestart={(link) => restart.mutate(link)}
          />
        )}
      </section>

      {editor?.kind === 'upstream' && (
        <UpstreamEditor
          key={editor.row ? `${editor.row.vhost}/${editor.row.name}` : 'new'}
          connId={connId}
          connection={connection}
          connections={connections.data ?? []}
          row={editor.row}
          defaultVhost={vhost ?? '/'}
          readOnly={readOnly}
          managedBy={editor.row && managedOf(editor.row)}
          onClose={() => setEditor(null)}
        />
      )}
      {editor?.kind === 'set' && (
        <UpstreamSetEditor
          key={editor.row ? `${editor.row.vhost}/${editor.row.name}` : 'new'}
          connId={connId}
          connection={connection}
          row={editor.row}
          upstreamsByVhost={upstreamsByVhost}
          defaultVhost={vhost ?? '/'}
          readOnly={readOnly}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}
