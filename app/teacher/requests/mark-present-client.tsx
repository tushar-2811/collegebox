"use client";

import { CheckCheck, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import type { RegularizableStudent } from "@/lib/data/teacher-register";

export function MarkPresentForm({ students }: { students: RegularizableStudent[] }) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const allIds = students.flatMap((student) => student.records.map((record) => record.recordId));

  function toggle(ids: string[], on: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    setSelected(next);
  }

  async function submit() {
    if (saving || !selected.size || reason.trim().length < 2) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch("/api/v1/attendance-records/regularize", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ recordIds: [...selected], reason }) });
      const body = (await response.json().catch(() => null)) as { error?: string; regularized?: number } | null;
      if (!response.ok) throw new Error(body?.error ?? "Attendance could not be updated.");
      const marked = body?.regularized ?? selected.size;
      toast.show(`${marked} ${marked === 1 ? "class" : "classes"} marked present.`);
      setSelected(new Set());
      setReason("");
      router.refresh();
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Attendance could not be updated." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="form-grid">
      <label className="checkbox-row"><input type="checkbox" checked={selected.size === allIds.length && allIds.length > 0} onChange={(event) => toggle(allIds, event.target.checked)} /> Select all ({allIds.length})</label>
      <div className="request-list">
        {students.map((student) => {
          const ids = student.records.map((record) => record.recordId);
          const all = ids.every((id) => selected.has(id));
          return (
            <fieldset className="request-card" key={student.id}>
              <legend className="visually-hidden">{student.name}</legend>
              <label className="checkbox-row record-title"><input type="checkbox" checked={all} onChange={(event) => toggle(ids, event.target.checked)} /> {student.name}{student.rollNumber ? ` · ${student.rollNumber}` : ""}</label>
              <div className="session-checks">
                {student.records.map((record) => (
                  <label key={record.recordId} className="checkbox-row session-check">
                    <input type="checkbox" checked={selected.has(record.recordId)} onChange={(event) => toggle([record.recordId], event.target.checked)} />
                    {record.date}{record.status === "PRESENT_UNVERIFIED" ? " · awaiting review" : " · absent"}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>
      <div className="field">
        <label htmlFor="markReason">Reason (shown in the attendance record)</label>
        <input className="input" id="markReason" value={reason} maxLength={160} onChange={(event) => setReason(event.target.value)} placeholder="For example: present in class, check-in failed on their phone" />
      </div>
      {message ? <p className={message.tone === "error" ? "form-error" : "record-note"} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p> : null}
      <div className="action-dock-phone"><span className="action-dock-info"><strong>{selected.size} selected</strong><span>{reason.trim().length < 2 ? "Add a reason first" : "Ready to save"}</span></span><Button onClick={() => void submit()} disabled={saving || !selected.size || reason.trim().length < 2}>{saving ? <LoaderCircle className="spin" size={17} /> : <CheckCheck size={17} />} Mark {selected.size || ""} present</Button></div>
    </div>
  );
}
