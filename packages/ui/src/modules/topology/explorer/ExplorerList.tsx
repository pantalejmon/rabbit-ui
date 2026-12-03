import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { StatsStore } from '../live/stats-store';
import { explorerKeyAction, type ExplorerAction } from './explorer-keys';
import type { ExplorerRow } from './explorer-rows';
import { ExplorerRowContent } from './ExplorerRowView';

/** Every row has this height; the list draws only the rows in view (1 000-node vhosts). */
const EXPLORER_ROW_PX = 28;
/** Rows drawn above and below the visible ones, so fast scrolling shows no gaps. */
const OVERSCAN_ROWS = 10;
/** Rows kept above a row the list jumps to. */
const JUMP_CONTEXT_ROWS = 1;

function levelOf(row: ExplorerRow): number {
  switch (row.type) {
    case 'section':
      return 1;
    case 'item':
      return 2;
    default:
      return 3;
  }
}

/** The action a click on a row stands for – the same as Enter. */
function clickAction(row: ExplorerRow): ExplorerAction | undefined {
  switch (row.type) {
    case 'section':
      return { type: 'toggle-section', section: row.section };
    case 'item':
      return { type: row.expanded ? 'collapse' : 'expand', nodeId: row.node.id };
    case 'details':
      return { type: 'show-on-graph', nodeId: row.node.id };
    case 'neighbour':
      return row.node && row.node.kind !== 'remote'
        ? { type: 'open-neighbour', nodeId: row.node.id }
        : undefined;
    default:
      return undefined;
  }
}

/** Keeps the list's scroll offset and height, to know which rows are in view. */
function useViewport() {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, scrollTop, setScrollTop, height };
}

export function ExplorerList({
  rows,
  store,
  activeKey,
  onActivate,
  onAction,
  label,
}: {
  rows: readonly ExplorerRow[];
  store: StatsStore;
  activeKey: string | undefined;
  onActivate: (key: string) => void;
  onAction: (action: ExplorerAction) => void;
  label: string;
}) {
  const idPrefix = useId();
  const { ref, scrollTop, setScrollTop, height } = useViewport();
  const activeIndex = rows.findIndex((r) => r.key === activeKey);

  // keep the active row in view – and therefore drawn, for aria-activedescendant
  useEffect(() => {
    const el = ref.current;
    if (!el || activeIndex < 0) {
      return;
    }
    const top = activeIndex * EXPLORER_ROW_PX;
    const bottom = el.scrollTop + el.clientHeight;
    if (top < el.scrollTop) {
      el.scrollTop = top;
    } else if (top + EXPLORER_ROW_PX > bottom + EXPLORER_ROW_PX) {
      // a jump (an opened neighbour): show the row near the top, with room for what it expands into
      el.scrollTop = top - JUMP_CONTEXT_ROWS * EXPLORER_ROW_PX;
    } else if (top + EXPLORER_ROW_PX > bottom) {
      el.scrollTop = top + EXPLORER_ROW_PX - el.clientHeight;
    }
  }, [activeIndex, ref]);

  const first = Math.max(0, Math.floor(scrollTop / EXPLORER_ROW_PX) - OVERSCAN_ROWS);
  const last = Math.min(
    rows.length,
    Math.ceil((scrollTop + height) / EXPLORER_ROW_PX) + OVERSCAN_ROWS,
  );

  const onKeyDown = (e: KeyboardEvent) => {
    const action = explorerKeyAction(rows, activeKey, e.key);
    if (!action) {
      return;
    }
    e.preventDefault();
    if (action.type === 'move') {
      onActivate(action.key);
    } else {
      onAction(action);
    }
  };

  return (
    <div
      ref={ref}
      className="explorer__list"
      role="tree"
      aria-label={label}
      tabIndex={0}
      aria-activedescendant={activeIndex >= 0 ? `${idPrefix}-${activeIndex}` : undefined}
      onKeyDown={onKeyDown}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      style={{ '--explorer-row-h': `${EXPLORER_ROW_PX}px` } as CSSProperties}
    >
      <div className="explorer__canvas" style={{ height: rows.length * EXPLORER_ROW_PX }}>
        {rows.slice(first, last).map((row, i) => {
          const index = first + i;
          const action = clickAction(row);
          const expandable = row.type === 'section' || row.type === 'item';
          return (
            <div
              key={row.key}
              id={`${idPrefix}-${index}`}
              role="treeitem"
              aria-level={levelOf(row)}
              aria-expanded={
                expandable ? (row.type === 'section' ? row.open : row.expanded) : undefined
              }
              aria-selected={index === activeIndex}
              className={`explorer__row explorer__row--${row.type}${action ? ' explorer__row--action' : ''}`}
              style={
                {
                  top: index * EXPLORER_ROW_PX,
                  '--explorer-level': levelOf(row),
                } as CSSProperties
              }
              onClick={() => {
                onActivate(row.key);
                if (action) {
                  onAction(action);
                }
              }}
            >
              <ExplorerRowContent row={row} store={store} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
