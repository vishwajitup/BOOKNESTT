'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Delete Record',
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onCancel();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="modal-card" style={{ maxWidth: 420 }}>
        <div className="modal-header" style={{ borderBottom: 'none', paddingBottom: 4, marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="confirm-icon-wrap">
              <AlertTriangle size={20} color="#dc2626" />
            </div>
            <h3 id="confirm-title">{title}</h3>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation dialog"
          >
            <X size={15} />
          </button>
        </div>

        <p style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.55, marginBottom: 18 }}>
          {message}
        </p>

        <div className="modal-actions" style={{ marginTop: 0 }}>
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-danger"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? (
              <>
                <Loader2 size={14} className="spin" /> Deleting...
              </>
            ) : (
              confirmLabel
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export function FeedbackBanner({
  error,
  success,
  onClear,
}: {
  error?: string;
  success?: string;
  onClear?: () => void;
}) {
  if (!error && !success) return null;

  return (
    <div
      className={error ? 'alert-err' : 'alert-ok'}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
      }}
      role="status"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {error ? (
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
        ) : (
          <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
        )}
        <span>{error || success}</span>
      </div>
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Dismiss message"
          style={{
            background: 'transparent',
            border: 'none',
            color: 'inherit',
            cursor: 'pointer',
            display: 'flex',
            padding: 2,
          }}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
