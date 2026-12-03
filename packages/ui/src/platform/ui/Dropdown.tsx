import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronsUpDown } from 'lucide-react';

export interface DropdownOption {
  value: string;
  label: ReactNode;
  hint?: ReactNode;
  marker?: ReactNode;
}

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
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const moveFocus = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
      return;
    }
    e.preventDefault();
    const items = [...(root.current?.querySelectorAll<HTMLButtonElement>('.menu__item') ?? [])];
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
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
        onClick={() => setOpen((o) => !o)}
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
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={false}
              className="menu__item"
              onClick={() => {
                onSelect(o.value);
                setOpen(false);
              }}
            >
              <span>{o.marker}</span>
              <span>
                {o.label}
                {o.hint && <small>{o.hint}</small>}
              </span>
            </button>
          ))}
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
