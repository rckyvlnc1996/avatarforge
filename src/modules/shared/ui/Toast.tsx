import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

type ToastKind = 'info' | 'error';
interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}
export interface ToastApi {
  show: (message: string, kind?: ToastKind) => void;
}

/** Info toasts stay at least this long (WCAG 2.2.1), and the timer pauses while the toast is touched, hovered or focused. */
export const INFO_TOAST_MS = 6000;

const ToastContext = createContext<ToastApi | null>(null);

/**
 * Toasts never take focus. Info toasts sit in a polite `status` region and close on their own after
 * INFO_TOAST_MS (paused on hover/focus/touch); errors are announced assertively and stay until dismissed.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((prev) => prev.filter((t) => t.id !== id)), []);

  const show = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = nextId.current++;
    setItems((prev) => [...prev.slice(-2), { id, message, kind }]);
  }, []);

  const api = useMemo(() => ({ show }), [show]);
  const infos = items.filter((t) => t.kind === 'info');
  const errors = items.filter((t) => t.kind === 'error');

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="af-toasts">
        {errors.length > 0 && (
          // role="alert" is announced when it appears, so it is only rendered while there is an error.
          <div className="af-toast-region" role="alert" aria-live="assertive">
            {errors.map((t) => (
              <Toast key={t.id} item={t} onDismiss={dismiss} />
            ))}
          </div>
        )}
        {/* Always present so polite messages added later are announced. */}
        <div className="af-toast-region" role="status" aria-live="polite">
          {infos.map((t) => (
            <Toast key={t.id} item={t} onDismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(INFO_TOAST_MS);
  const autoClose = item.kind === 'info';

  useEffect(() => {
    if (!autoClose || paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => onDismiss(item.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(1000, remaining.current - (Date.now() - started));
    };
  }, [autoClose, paused, item.id, onDismiss]);

  const pause = () => setPaused(true);
  const resume = () => setPaused(false);

  return (
    <div
      className={`af-toast${item.kind === 'error' ? ' af-toast--error' : ''}`}
      data-paused={paused || undefined}
      onPointerEnter={pause}
      onPointerDown={pause}
      onPointerLeave={resume}
      onFocus={pause}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) resume();
      }}
    >
      <span className="af-toast-msg">{item.message}</span>
      <button type="button" className="af-toast-close" aria-label="Dismiss notification" onClick={() => onDismiss(item.id)}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

/** The toast API, or null outside a ToastProvider (for hooks that are also used without one). */
export function useOptionalToast(): ToastApi | null {
  return useContext(ToastContext);
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
