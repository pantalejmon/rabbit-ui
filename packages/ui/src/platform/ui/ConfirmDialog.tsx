import { useEffect, useState, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import { ManagedNotice } from '../connections/ManagedByKubernetes';

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  /** The user must type this (the object name) – used on production connections. */
  typeToConfirm?: string | undefined;
  danger?: boolean;
  /** The object is declared in Kubernetes: the change may be undone by its operator. */
  managedBy?: ManagedObject | undefined;
}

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
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    // capture phase, stopped: Escape cancels only this dialog, not the drawer it was opened from
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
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
