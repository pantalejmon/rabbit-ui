import { TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ManagedNotice } from '@platform/connections/ManagedByKubernetes';
import type { ConfirmOptions } from './confirm-dialog.dto';
import type { JSX } from 'react';

/** Modal confirmation for destructive actions. Escape and the scrim cancel. */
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
}): JSX.Element {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    // capture phase, stopped: Escape cancels only this dialog, not the drawer it was opened from
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onCancel]);

  const confirmed = !options.typeToConfirm || typed === options.typeToConfirm;
  return (
    <>
      <div className="scrim" style={{ zIndex: 90 }} onClick={onCancel} />
      <div className="modal" role="alertdialog" aria-modal="true" aria-label={options.title}>
        <div className="modal__head">
          {options.danger && <TriangleAlert size={18} style={{ color: 'var(--err)' }} />}
          <h2>{options.title}</h2>
        </div>
        <div className="modal__body">
          {options.managedBy && <ManagedNotice object={options.managedBy} />}
          {options.body}
          {options.typeToConfirm && (
            <label className="field">
              <span className="field__label">
                <span>
                  This is a production connection. Type{' '}
                  <b className="mono">{options.typeToConfirm}</b> to confirm.
                </span>
              </span>
              <input
                className="input input--mono"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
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
            className={options.danger ? 'btn btn--danger' : 'btn btn--primary'}
            onClick={onConfirm}
            disabled={!confirmed || busy}
            autoFocus={!options.typeToConfirm}
          >
            {busy ? 'Working…' : options.confirmLabel}
          </button>
        </div>
      </div>
    </>
  );
}
