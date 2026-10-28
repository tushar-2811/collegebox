"use client";

import { ChevronDown, ChevronUp, LoaderCircle, Mail, UserRoundX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { downloadWorkbook } from "./roster-file";
import { useConfirm } from "@/components/confirm-dialog";

export type NotJoinedClass = { key: string; label: string; detail: string; students: { inviteId: string; name: string; rollNumber: string; expired: boolean }[] };

// Students invited but not signed up yet, grouped by class, with one "Remind all" per class. Reminding issues fresh
// links (emailed when email is on, otherwise downloaded as Excel), so expired links work again.
export function NotJoinedPanel({ classes, emailReady }: { classes: NotJoinedClass[]; emailReady: boolean }) {
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const total = classes.reduce((sum, group) => sum + group.students.length, 0);

  async function remind(group: NotJoinedClass) {
    if (!await confirm({ title: `Remind ${group.students.length} ${group.students.length === 1 ? "student" : "students"} in ${group.label}?`, message: <p>{emailReady ? "Each gets an email with a fresh invitation link." : "Fresh invitation links download as an Excel file for you to share."} Their previous links stop working.</p>, confirmLabel: emailReady ? "Send reminders" : "Create fresh links" })) return;
    setPending(group.key); setError(null);
    try {
      let done = 0;
      let skipped = 0;
      const ids = group.students.map((student) => student.inviteId);
      // The bulk endpoint takes up to 100 invitations at a time.
      for (let start = 0; start < ids.length; start += 100) {
        const response = await fetch("/api/v1/staff-invites/bulk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "resend", ids: ids.slice(start, start + 100), sendEmail: emailReady }) });
        const body = (await response.json().catch(() => null)) as { error?: string; done?: number; skipped?: unknown[]; linksWorkbook?: string } | null;
        if (!response.ok || !body) throw new Error(body?.error ?? "The reminders could not be sent.");
        done += body.done ?? 0;
        skipped += body.skipped?.length ?? 0;
        if (body.linksWorkbook) downloadWorkbook(body.linksWorkbook, `collegebox-${group.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-links${start ? `-${start / 100 + 1}` : ""}.xlsx`);
      }
      toast.show(`${done} ${done === 1 ? "student" : "students"} ${emailReady ? "emailed a fresh link" : "given fresh links (downloaded as Excel)"}.${skipped ? ` ${skipped} skipped.` : ""}`);
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(null); }
  }

  if (!classes.length) return null;
  return (
    <section className="surface not-joined">
      <div className="surface-header"><h2><UserRoundX size={18} aria-hidden /> Not joined yet · {total}</h2></div>
      <ul>
        {classes.map((group) => {
          const expired = group.students.filter((student) => student.expired).length;
          return (
            <li key={group.key}>
              <div className="not-joined-row">
                <button type="button" className="not-joined-toggle" aria-expanded={open === group.key} onClick={() => setOpen(open === group.key ? null : group.key)}>
                  {open === group.key ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                  <span><strong>{group.label}</strong><span className="record-subtitle">{group.detail} · {group.students.length} not joined{expired ? ` · ${expired} ${expired === 1 ? "link" : "links"} expired` : ""}</span></span>
                </button>
                <Button variant="secondary" disabled={pending !== null} onClick={() => void remind(group)}>{pending === group.key ? <LoaderCircle className="spin" size={17} /> : <Mail size={17} />} Remind all</Button>
              </div>
              {open === group.key ? <ol className="not-joined-names">{group.students.map((student) => <li key={student.inviteId}>{student.rollNumber} · {student.name}{student.expired ? <span className="status-chip warning">Link expired</span> : null}</li>)}</ol> : null}
            </li>
          );
        })}
      </ul>
      {error ? <p className="form-error surface-body" role="alert">{error}</p> : null}
    </section>
  );
}
