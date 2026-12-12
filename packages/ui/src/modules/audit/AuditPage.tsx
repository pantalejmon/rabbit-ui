import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, Search } from 'lucide-react';
import type { AuditEntry } from '@rabbit-ui/core/platform/audit-contract.dto';
import { problemOf } from '@platform/api/http.util';
import { PageHeader } from '@platform/ui/PageHeader';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import { auditApi } from './audit.api';
import { AuditTable } from './AuditTable';
import './audit.css';
import type { JSX } from 'react';

/** Words of an entry the filter matches against. */
function haystack(entry: AuditEntry): string {
  return [
    entry.user,
    entry.connection,
    entry.vhost,
    entry.action,
    JSON.stringify(entry.target),
    entry.error,
  ]
    .join(' ')
    .toLowerCase();
}

/** The most recent writes made through rabbit-ui. Admins only – the server checks that too. */
export function AuditPage(): JSX.Element {
  const [filter, setFilter] = useState('');
  const audit = useQuery({ queryKey: ['audit'], queryFn: auditApi.recent });
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const entries = (audit.data?.entries ?? []).filter((entry) => {
    const text = haystack(entry);
    return words.every((word) => text.includes(word));
  });

  return (
    <div className="page">
      <PageHeader
        title="Audit log"
        description={
          audit.data
            ? `Writes made through rabbit-ui, newest first. The server keeps the last ${audit.data.capacity}; every one is also in its log.`
            : 'Writes made through rabbit-ui, newest first.'
        }
        actions={
          <button className="btn" onClick={() => void audit.refetch()} disabled={audit.isFetching}>
            <RefreshCw /> Refresh
          </button>
        }
      />
      {audit.isError && (
        <ProblemNotice title="Cannot load the audit log" problem={problemOf(audit.error)} />
      )}
      {audit.isSuccess && (
        <div className="panel">
          <div className="table-toolbar">
            <div className="input-with-icon table-toolbar__search">
              <Search />
              <input
                className="input"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="Filter by user, connection, action or name"
                aria-label="Filter audit entries"
              />
            </div>
          </div>
          {entries.length === 0 ? (
            <p className="panel__empty">
              {filter
                ? 'No entry matches the filter.'
                : 'Nothing has been changed since the server started.'}
            </p>
          ) : (
            <AuditTable entries={entries} />
          )}
        </div>
      )}
    </div>
  );
}
