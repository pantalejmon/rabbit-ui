import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { Search, X } from 'lucide-react';
import { FocusDepthPicker } from '../FocusDepthPicker';
import { useCurrent } from '../useCurrent';
import { rankCommands, type Command, type CommandSource } from './commands';
import { useBuiltinCommands } from './useBuiltinCommands';
import './palette.css';

/** All loaded commands in one list – stable between renders while the data is (`combine`). */
function combine(results: Array<UseQueryResult<Command[]>>) {
  return {
    commands: results.flatMap((r) => r.data ?? []),
    loading: results.some((r) => r.isFetching),
    failed: results.some((r) => r.isError),
  };
}

/** Jump anywhere or run an action by typing (docs/navigation.md#command-palette). */
export function CommandPalette({
  sources,
  onClose,
}: {
  sources: readonly CommandSource[];
  onClose: () => void;
}) {
  const [, navigate] = useLocation();
  const { connId, vhost } = useCurrent();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const builtin = useBuiltinCommands();
  const ctx = connId ? { connId, vhost } : undefined;
  const loaded = useQueries({
    queries: sources.map((source) => ({
      queryKey: ['palette', ...(ctx ? source.key(ctx) : [])],
      queryFn: () => (ctx ? source.load(ctx) : Promise.resolve([])),
      enabled: ctx !== undefined && (source.enabled?.(ctx) ?? true),
    })),
    combine,
  });
  const results = useMemo(
    () => rankCommands([...builtin, ...loaded.commands], query),
    [builtin, loaded.commands, query],
  );

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (command: Command | undefined) => {
    if (!command) {
      return;
    }
    onClose();
    if (command.href) {
      navigate(command.href);
    }
    command.perform?.();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    if (e.key in moves && results.length > 0) {
      e.preventDefault();
      setActive((a) => (a + moves[e.key]! + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[active]);
    } else if (e.key === 'Escape') {
      // only the palette closes – not a drawer under it, nor the topology selection
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  const optionId = (i: number) => `${listId}-${i}`;
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="palette__search">
          <Search aria-hidden="true" />
          <input
            ref={input}
            className="palette__input"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results.length > 0 ? optionId(active) : undefined}
            aria-label="Search for a page, object or action"
            placeholder="Go to a queue, exchange, shovel, page, connection or vhost…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            autoFocus
          />
          <span className="palette__hops" aria-hidden="true">
            Hops
          </span>
          {/* back to the search, so typing and Enter go on where they were */}
          <FocusDepthPicker onPick={() => input.current?.focus()} />
          <button className="btn btn--ghost btn--icon btn--sm" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        <ul className="palette__list" id={listId} role="listbox" ref={list}>
          {results.map((c, i) => (
            <li key={c.id} role="presentation">
              {(i === 0 || results[i - 1]?.group !== c.group) && (
                <div className="palette__group" aria-hidden="true">
                  {c.group}
                </div>
              )}
              <div
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                aria-label={`${c.label}${c.detail ? `, ${c.detail}` : ''} (${c.group})`}
                className="palette__item"
                onMouseMove={() => setActive(i)}
                onClick={() => run(c)}
              >
                {c.icon && <c.icon aria-hidden="true" />}
                <span className="palette__label">{c.label}</span>
                {c.detail && <span className="palette__detail">{c.detail}</span>}
              </div>
            </li>
          ))}
        </ul>
        <div className="palette__foot" aria-live="polite">
          {results.length === 0 && !loaded.loading && <span>Nothing matches “{query}”.</span>}
          {loaded.loading && <span>Loading objects…</span>}
          {loaded.failed && !loaded.loading && (
            <span className="text-err">Some objects could not be loaded.</span>
          )}
          <span className="palette__keys">
            <kbd>Up</kbd> <kbd>Down</kbd> to move, <kbd>Enter</kbd> to open, <kbd>Esc</kbd> to close
          </span>
        </div>
      </div>
    </>
  );
}
