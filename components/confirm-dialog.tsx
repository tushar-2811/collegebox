"use client";

import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type ConfirmOptions = {
  title: string;
  // What will happen, in plain words.
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  // "danger" for actions that remove or stop something (revoke, deactivate); "primary" otherwise.
  tone?: "primary" | "danger";
};
type Pending = ConfirmOptions & { resolve: (confirmed: boolean) => void };

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

// An in-app replacement for window.confirm: a centred dialog that says what the action will do, with a coloured action
// button and Cancel. `await confirm({...})` resolves true only when the action button is pressed.
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (pending && !dialog.current?.open) dialog.current?.showModal(); }, [pending]);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    setPending((current) => { current?.resolve(false); return { ...options, resolve }; });
  }), []);

  function finish(confirmed: boolean) {
    pending?.resolve(confirmed);
    dialog.current?.close();
    setPending(null);
  }

  const Icon = pending?.tone === "danger" ? AlertTriangle : CheckCircle2;
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending ? (
        <dialog ref={dialog} className={`review-dialog confirm-dialog ${pending.tone ?? "primary"}`} aria-labelledby="confirm-title" aria-describedby="confirm-message" onCancel={(event) => { event.preventDefault(); finish(false); }}>
          <div className="form-grid">
            <div className="confirm-head">
              <span className="confirm-icon" aria-hidden><Icon size={20} /></span>
              <h2 id="confirm-title">{pending.title}</h2>
              <Button type="button" size="icon" variant="ghost" aria-label="Cancel" title="Cancel" onClick={() => finish(false)}><X size={18} /></Button>
            </div>
            <div id="confirm-message" className="confirm-message">{pending.message}</div>
            <div className="confirm-actions">
              <Button type="button" variant="ghost" onClick={() => finish(false)}>{pending.cancelLabel ?? "Cancel"}</Button>
              <Button type="button" variant={pending.tone === "danger" ? "danger" : "primary"} autoFocus onClick={() => finish(true)}>{pending.confirmLabel}</Button>
            </div>
          </div>
        </dialog>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used inside ConfirmProvider.");
  return confirm;
}
