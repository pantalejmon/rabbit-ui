import { ArrowRightLeft, ChevronRight, Inbox } from 'lucide-react';
import { displayName } from '@rabbit-ui/core/topology/model.logic';
import { fmtInt } from '@platform/format/format.util';
import { useNodeStats, type StatsStore } from '../live/stats-store';
import type { ExplorerRow } from './explorer-rows';

const SECTION_LABEL = { queues: 'Queues', exchanges: 'Exchanges' } as const;
const SECTION_ICON = { queues: Inbox, exchanges: ArrowRightLeft } as const;

function QueueCount({ store, id }: { store: StatsStore; id: string }) {
  const messages = useNodeStats(store, id)?.messages;
  return messages === undefined ? null : (
    <span className="explorer__meta" title={`${fmtInt(messages)} messages`}>
      {fmtInt(messages)}
    </span>
  );
}

export interface RowProps {
  row: ExplorerRow;
  store: StatsStore;
}

/** The content of one explorer line; the list positions it and handles clicks and keys. */
export function ExplorerRowContent({ row, store }: RowProps) {
  if (row.type === 'section') {
    const Icon = SECTION_ICON[row.section];
    return (
      <>
        <ChevronRight className="explorer__chevron" aria-hidden />
        <Icon aria-hidden />
        <span className="explorer__name">{SECTION_LABEL[row.section]}</span>
        {row.count !== undefined && <span className="explorer__meta">{fmtInt(row.count)}</span>}
      </>
    );
  }
  const name = displayName(row.node);
  const Icon = row.node.kind === 'queue' ? Inbox : ArrowRightLeft;
  return (
    <>
      <Icon aria-hidden />
      <span className="explorer__name" title={`${name} – show on the graph`}>
        {name}
      </span>
      {row.node.kind === 'queue' ? (
        <QueueCount store={store} id={row.node.id} />
      ) : (
        <span className="explorer__meta">{row.node.type}</span>
      )}
    </>
  );
}
