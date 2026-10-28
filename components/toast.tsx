"use client";

import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

type Tone = "success" | "info" | "error";
type ToastOptions = { tone?: Tone; duration?: number; action?: { label: string; onClick: () => void } };
type Toast = ToastOptions & { id: number; message: string };
type ShowToast = (message: string, options?: ToastOptions) => number;

const ToastContext = createContext<{ show: ShowToast; dismiss: (id: number) => void } | null>(null);
const icons = { success: CheckCircle2, info: Info, error: TriangleAlert };

// Short confirmations ("Saved", "Request sent") that slide in at the bottom and leave on their own. An optional action
// (such as Undo) keeps the message up a little longer and dismisses it when clicked.
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, number>());
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback<ShowToast>((message, options = {}) => {
    const id = nextId.current++;
    // At most three at once; the oldest goes first.
    setToasts((current) => [...current.slice(-2), { ...options, id, message }]);
    timers.current.set(id, window.setTimeout(() => dismiss(id), options.duration ?? (options.action ? 6000 : 4000)));
    return id;
  }, [dismiss]);

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((toast) => {
          const tone = toast.tone ?? "success";
          const Icon = icons[tone];
          return (
            <div className={`toast toast-${tone}`} key={toast.id}>
              <Icon size={18} aria-hidden />
              <span>{toast.message}</span>
              {toast.action ? <button type="button" className="toast-action" onClick={() => { toast.action!.onClick(); dismiss(toast.id); }}>{toast.action.label}</button> : null}
              <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => dismiss(toast.id)}><X size={16} /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider.");
  return context;
}
