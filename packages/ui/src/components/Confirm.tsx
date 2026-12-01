import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  /** User must type this text (object name) – used on production connections. */
  typeToConfirm?: string | undefined;
  danger?: boolean;
}

/** Modal confirmation. Production connections require typing the object name. */
export function ConfirmDialog({
  options,
  onConfirm,
  onCancel,
  busy,
  error,
}: {
  options: ConfirmOptions;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  error?: string | undefined;
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const ok = !options.typeToConfirm || typed === options.typeToConfirm;
  return (
    <>
      <div className="drawer-backdrop" style={{ zIndex: 90 }} onClick={onCancel} />
      <div className="modal" role="alertdialog" aria-modal="true" aria-label={options.title}>
        <div className="modal__head">
          {options.danger && <AlertTriangle size={16} style={{ color: 'var(--err)' }} />}
          <h2>{options.title}</h2>
        </div>
        <div className="modal__body">
          {options.body}
          {options.typeToConfirm && (
            <label className="field" style={{ marginTop: 'var(--space-3)' }}>
              <span className="label">
                Production · type <b style={{ color: 'var(--text-1)' }}>{options.typeToConfirm}</b>{' '}
                to confirm
              </span>
              <input
                className="input input--mono"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoFocus
              />
            </label>
          )}
          {error && <span className="field__error">{error}</span>}
        </div>
        <div className="modal__foot">
          <button className="btn btn--ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            className={options.danger ? 'btn btn--danger-solid' : 'btn btn--primary'}
            onClick={onConfirm}
            disabled={!ok || busy}
            autoFocus={!options.typeToConfirm}
          >
            {busy ? 'Working…' : options.confirmLabel}
          </button>
        </div>
      </div>
    </>
  );
}
