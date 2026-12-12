import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { StatsStore } from '../live/stats.store';
import { explorerKeyAction } from './explorer-keys.logic';
import { ExplorerRowContent } from './ExplorerRowView';
import type { ExplorerAction } from './explorer-keys.dto';
import type { ExplorerRow } from './explorer-rows.dto';
import type { JSX } from 'react';

/** Every row has this height; the list draws only the rows in view (1 000-node vhosts). */
const EXPLORER_ROW_PX = 28;
/** Rows drawn above and below the visible ones, so fast scrolling shows no gaps. */
const OVERSCAN_ROWS = 10;

const levelOf = (row: ExplorerRow) => (row.type === 'section' ? 1 : 2);

/** The action a click on a row stands for – the same as Enter. */
function clickAction(row: ExplorerRow): ExplorerAction {
  return row.type === 'section'
    ? { type: 'toggle-section', section: row.section }
    : { type: 'open', node: row.node };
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
}): JSX.Element {
  const idPrefix = useId();
  const { ref, scrollTop, setScrollTop, height } = useViewport();
  const activeIndex = rows.findIndex((row) => row.key === activeKey);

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
    } else if (top + EXPLORER_ROW_PX > bottom) {
      el.scrollTop = top + EXPLORER_ROW_PX - el.clientHeight;
    }
  }, [activeIndex, ref]);

  const first = Math.max(0, Math.floor(scrollTop / EXPLORER_ROW_PX) - OVERSCAN_ROWS);
  const last = Math.min(
    rows.length,
    Math.ceil((scrollTop + height) / EXPLORER_ROW_PX) + OVERSCAN_ROWS,
  );

  const onKeyDown = (event: KeyboardEvent) => {
    const action = explorerKeyAction(rows, activeKey, event.key);
    if (!action) {
      return;
    }
    event.preventDefault();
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
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      style={{ '--explorer-row-h': `${EXPLORER_ROW_PX}px` } as CSSProperties}
    >
      <div className="explorer__canvas" style={{ height: rows.length * EXPLORER_ROW_PX }}>
        {rows.slice(first, last).map((row, offset) => {
          const index = first + offset;
          return (
            <div
              key={row.key}
              id={`${idPrefix}-${index}`}
              role="treeitem"
              aria-level={levelOf(row)}
              aria-expanded={row.type === 'section' ? row.open : undefined}
              aria-selected={index === activeIndex}
              className={`explorer__row explorer__row--${row.type} explorer__row--action`}
              style={
                {
                  top: index * EXPLORER_ROW_PX,
                  '--explorer-level': levelOf(row),
                } as CSSProperties
              }
              onClick={() => {
                onActivate(row.key);
                onAction(clickAction(row));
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
