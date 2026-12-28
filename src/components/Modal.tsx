'use client';

import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';

/**
 * Shared accessible modal shell with backdrop blur, spring entrance animation,
 * Escape-to-close, and backdrop-click dismissal.
 */
export default function AnimatedModal({
  open,
  title,
  subtitle,
  onClose,
  busy = false,
  maxWidth = 520,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  busy?: boolean;
  maxWidth?: number;
  children: React.ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div className="modal-card" style={{ maxWidth }}>
        <div className="modal-header">
          <div>
            <h3 id={titleId}>{title}</h3>
            {subtitle && (
              <p style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
