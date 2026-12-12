import { ArrowRightLeft, Inbox } from 'lucide-react';
import type { ExplorerSection } from './explorer-rows.dto';
import type { JSX } from 'react';

/** The explorer on a collapsed rail: one button per list, which opens the rail on it. */
export function ExplorerRail({
  onOpen,
}: {
  onOpen: (section: ExplorerSection) => void;
}): JSX.Element {
  return (
    <div className="rail__group">
      <button
        className="rail__item explorer__rail-button"
        onClick={() => onOpen('queues')}
        title="Queues"
      >
        <Inbox aria-hidden />
        <span className="sr-only">Show queues</span>
      </button>
      <button
        className="rail__item explorer__rail-button"
        onClick={() => onOpen('exchanges')}
        title="Exchanges"
      >
        <ArrowRightLeft aria-hidden />
        <span className="sr-only">Show exchanges</span>
      </button>
    </div>
  );
}
