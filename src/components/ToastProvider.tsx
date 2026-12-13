'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
  duration: number;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant, duration?: number) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const NOOP = () => {};
const ToastContext = createContext<ToastContextValue>({
  showToast: NOOP,
  success: NOOP,
  error: NOOP,
  info: NOOP,
});

/** Returns helpers to trigger animated toast notifications anywhere in the app. */
export function useToast() {
  return useContext(ToastContext);
}

/** Provides global animated toast notifications with auto-dismiss progress indicators. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = 'info', duration = 3800) => {
      if (!message) return;
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant, duration }]);
      const timer = setTimeout(() => dismiss(id), duration);
      timers.current.set(id, timer);
    },
    [dismiss]
  );

  const success = useCallback((m: string) => showToast(m, 'success'), [showToast]);
  const error = useCallback((m: string) => showToast(m, 'error', 4800), [showToast]);
  const info = useCallback((m: string) => showToast(m, 'info'), [showToast]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, success, error, info }}>
      {children}
      {toasts.length > 0 && (
        <div className="toast-stack" role="region" aria-label="Notifications" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item toast-${t.variant}`}>
              <div className="toast-icon">
                {t.variant === 'success' ? (
                  <CheckCircle2 size={17} />
                ) : t.variant === 'error' ? (
                  <AlertTriangle size={17} />
                ) : (
                  <Info size={17} />
                )}
              </div>
              <div className="toast-body">{t.message}</div>
              <button
                type="button"
                className="toast-close"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
              <span
                className="toast-progress"
                style={{ animationDuration: `${t.duration}ms` }}
                aria-hidden="true"
              />
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}
