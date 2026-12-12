import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FolderOpen } from 'lucide-react';
import { failed } from '@rabbit-ui/core/platform/requests-contract.logic';
import type { RequestLogEntry } from '@rabbit-ui/core/platform/requests-contract.dto';
import { problemOf, problemText } from '@platform/api/http';
import { useMeta } from '@platform/connections/queries';
import { fmtInt, fmtTime } from '@platform/format/format';
import { usePoll } from '@platform/shell/settings';
import { Badge } from '@platform/ui/Badge';
import { Drawer } from '@platform/ui/Drawer';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { requestsApi } from './requests.api';

/**
 * The broker calls rabbit-ui made for the viewer, newest first (docs/navigation.md#requests):
 * what was asked, what came back and how long it took – never a body.
 */
export function RequestsDrawer({
  connectionId,
  onClose,
}: {
  /** The connection open in the app, offered as a filter. */
  connectionId: string | undefined;
  onClose: () => void;
}) {
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [thisConnection, setThisConnection] = useState(connectionId !== undefined);
  const filterConnection = thisConnection ? connectionId : undefined;
  const list = useQuery({
    queryKey: ['requests', errorsOnly, filterConnection],
    queryFn: () => requestsApi.list({ errorsOnly, connectionId: filterConnection }),
    refetchInterval: usePoll(),
  });
  const entries = list.data?.entries ?? [];

  return (
    <Drawer
      wide
      flush
      title="Requests"
      subtitle={`The last ${list.data?.capacity ?? 500} calls to the broker made for you – method, path, status and time; bodies are never kept.`}
      onClose={onClose}
      footer={<ServerLog />}
    >
      <div className="requests__filters">
        <label className="check">
          <input
            type="checkbox"
            checked={errorsOnly}
            onChange={(e) => setErrorsOnly(e.target.checked)}
          />
          Failed only
        </label>
        {connectionId !== undefined && (
          <label className="check">
            <input
              type="checkbox"
              checked={thisConnection}
              onChange={(e) => setThisConnection(e.target.checked)}
            />
            This connection only
          </label>
        )}
      </div>
      {list.isError && <ProblemNotice problem={problemOf(list.error)} />}
      {list.isSuccess && entries.length === 0 ? (
        <p className="panel__empty">{errorsOnly ? 'No failed calls.' : 'No calls yet.'}</p>
      ) : (
        <RequestsTable entries={entries} showConnection={filterConnection === undefined} />
      )}
    </Drawer>
  );
}

function RequestsTable({
  entries,
  showConnection,
}: {
  entries: RequestLogEntry[];
  showConnection: boolean;
}) {
  return (
    <div className="table-wrap">
      <table className="table requests-table">
        <thead>
          <tr>
            <th>Time</th>
            <th>Request</th>
            <th>Result</th>
            <th className="r">Took</th>
            <th>For</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={`${e.at}-${i}`}>
              <td className="nowrap num">{fmtTime(new Date(e.at))}</td>
              <td>
                <RequestLine method={e.method} path={e.path} />
                {(showConnection || e.service !== 'management') && (
                  <div className="cell-secondary">
                    {[showConnection && e.connectionId, e.service === 'prometheus' && 'Prometheus']
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                {e.error && <div className="cell-secondary text-err">{e.error}</div>}
              </td>
              <td className="nowrap">
                <Badge tone={failed(e) ? 'err' : 'ok'}>{e.status ?? 'No response'}</Badge>
              </td>
              <td className="r nowrap num">{fmtInt(e.ms)} ms</td>
              <td className="text-2">{e.by ?? e.background}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Method and path; a long query (column lists) on its own line, cut short, whole on hover. */
function RequestLine({ method, path }: { method: string; path: string }) {
  const q = path.indexOf('?');
  const query = q < 0 ? '' : path.slice(q);
  return (
    <>
      <span className="mono">
        <span className="requests-table__method">{method}</span> {q < 0 ? path : path.slice(0, q)}
      </span>
      {query && (
        <div className="mono requests-table__query" title={query}>
          {query}
        </div>
      )}
    </>
  );
}

/** Desktop app: where the embedded server writes its log, and a way to open it. */
function ServerLog() {
  const meta = useMeta().data;
  const reveal = useMutation({ mutationFn: requestsApi.revealLogFile });
  if (!meta?.logFile) {
    return null;
  }
  return (
    <div className="requests__log">
      <span className="text-2">
        Server log: <span className="mono">{meta.logFile}</span>
      </span>
      {reveal.isError && <span className="field__error">{problemText(reveal.error)}</span>}
      {meta.canRevealLogFile && (
        <button className="btn btn--sm" onClick={() => reveal.mutate()}>
          <FolderOpen /> Show in folder
        </button>
      )}
    </div>
  );
}
