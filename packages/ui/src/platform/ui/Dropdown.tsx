import { Check, ChevronsUpDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DropdownOption } from './dropdown.dto';
import type { JSX } from 'react';

/** Longer lists get a filter above them. */
const FILTER_FROM_OPTIONS = 8;

/** A button showing the current value that opens a keyboard-navigable list. */
export function Dropdown({
  label,
  value,
  sub,
  leading,
  options,
  onSelect,
  footer,
  menuLabel,
  selected,
}: {
  /** Accessible name of the trigger. */
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  leading?: ReactNode;
  options: DropdownOption[];
  onSelect: (value: string) => void;
  footer?: (close: () => void) => ReactNode;
  menuLabel?: string;
  /** The current option's value: marked, and focused when the menu opens. */
  selected?: string;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const withFilter = options.length > FILTER_FROM_OPTIONS;
  const needle = filter.trim().toLowerCase();
  const shown = needle
    ? options.filter((option) => (option.text ?? option.value).toLowerCase().includes(needle))
    : options;

  const toggle = (next: boolean) => {
    setFilter('');
    setOpen(next);
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    // start on the current option, or in the filter of a long list
    const start = withFilter
      ? root.current?.querySelector<HTMLInputElement>('.menu__filter')
      : (root.current?.querySelector<HTMLButtonElement>('.menu__item[aria-selected="true"]') ??
        root.current?.querySelector<HTMLButtonElement>('.menu__item'));
    start?.focus();
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, withFilter]);

  const moveFocus = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    event.preventDefault();
    const items = [
      ...(root.current?.querySelectorAll<HTMLButtonElement>('.menu .menu__item') ?? []),
    ];
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    items[(current + step + items.length) % items.length]?.focus();
  };

  return (
    <div className="select" ref={root}>
      <button
        type="button"
        className="select__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        ref={trigger}
        onClick={() => toggle(!open)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            toggle(true);
          }
        }}
      >
        {leading}
        <span className="select__value">
          <b>{value}</b>
          {sub && <span>{sub}</span>}
        </span>
        <ChevronsUpDown size={14} className="text-3" />
      </button>
      {open && (
        <div className="menu" role="listbox" onKeyDown={moveFocus}>
          {menuLabel && <div className="menu__label">{menuLabel}</div>}
          {withFilter && (
            <input
              className="input menu__filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filter"
              aria-label={`Filter ${menuLabel?.toLowerCase() ?? 'options'}`}
            />
          )}
          {shown.map((dropdownOption) => (
            <button
              key={dropdownOption.value}
              type="button"
              role="option"
              aria-selected={dropdownOption.value === selected}
              className="menu__item"
              onClick={() => {
                onSelect(dropdownOption.value);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <span>{dropdownOption.marker}</span>
              <span>
                {dropdownOption.label}
                {dropdownOption.hint && <small>{dropdownOption.hint}</small>}
              </span>
              {dropdownOption.value === selected && <Check className="menu__check" aria-hidden />}
            </button>
          ))}
          {shown.length === 0 && <div className="menu__empty">Nothing matches</div>}
          {footer && (
            <>
              <div className="menu__sep" />
              {footer(() => setOpen(false))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
