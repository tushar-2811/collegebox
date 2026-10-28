"use client";

import { ArrowRight, CheckCircle2, LoaderCircle, Search, X } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";

type BatchRow = { id: string; label: string; current: string; next: { id: string; name: string } | null };
type Check = { batchId: string; label: string; programName: string; current: string | null; next: { id: string; name: string } | null; students: number; invites: number; blocker: string | null };
type Result = { batchId: string; label: string; status: "ADVANCED" | "SKIPPED"; reason?: string; termName?: string; students?: number; invitesMoved?: number };

// Batch semesters on Admin → Academics: advance one batch with its own button, or tick several, preview what will
// happen to each, and advance the ready ones together.
export function BatchAdvancePanel({ batches }: { batches: BatchRow[] }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const advanceable = batches.filter((batch) => batch.next);
  const allChosen = advanceable.length > 0 && advanceable.every((batch) => selected.has(batch.id));
  const ready = checks?.filter((check) => !check.blocker) ?? [];

  function toggle(id: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    setSelected(next); setChecks(null);
  }

  async function post(url: string, body: unknown) {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(result?.error ?? "The batches could not be advanced.");
    return result;
  }

  async function preview() {
    setPending("preview"); setError(null); setResults(null);
    try { setChecks((await post("/api/v1/batches/advance", { batchIds: [...selected], dryRun: true })).batches); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(null); }
  }

  async function advanceReady() {
    if (!ready.length) return;
    const students = ready.reduce((sum, check) => sum + check.students, 0);
    const invites = ready.reduce((sum, check) => sum + check.invites, 0);
    if (!await confirm({
      title: `Advance ${ready.length} ${ready.length === 1 ? "batch" : "batches"}?`,
      message: <><p>{students} {students === 1 ? "student moves" : "students move"} to the next semester{invites ? `, and ${invites} open ${invites === 1 ? "invitation moves" : "invitations move"} with them` : ""}:</p><ul>{ready.map((check) => <li key={check.batchId}>{check.programName} {check.label}: {check.current} → {check.next?.name}</li>)}</ul><p>Past attendance stays in its own semester.</p></>,
      confirmLabel: `Advance ${ready.length} ${ready.length === 1 ? "batch" : "batches"}`,
    })) return;
    setPending("advance"); setError(null);
    try {
      const body = await post("/api/v1/batches/advance", { batchIds: ready.map((check) => check.batchId), dryRun: false });
      setResults(body.results); setChecks(null); setSelected(new Set());
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(null); }
  }

  async function advanceOne(batch: BatchRow) {
    if (!batch.next || !await confirm({ title: `Advance ${batch.label} to ${batch.next.name}?`, message: <p>Every student in {batch.label} moves from {batch.current} to {batch.next.name}, and their open invitations move with them. Past attendance stays in its own semester.</p>, confirmLabel: `Advance to ${batch.next.name}` })) return;
    setPending(batch.id); setError(null); setResults(null); setChecks(null);
    try {
      const body = await post(`/api/v1/batches/${batch.id}/advance`, { termId: batch.next.id });
      setResults([{ batchId: batch.id, label: batch.label, status: "ADVANCED", termName: body.termName ?? batch.next.name, students: body.advanced, invitesMoved: body.invitesMoved }]);
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(null); }
  }

  return (
    <section className="surface">
      <div className="surface-header"><h2>Batch semesters</h2></div>
      <div className="surface-body form-grid">
        <p className="record-note">Advance a batch when its semester ends. Tick several batches to preview and advance them together.</p>
        {advanceable.length ? <label className="checkbox-row"><input type="checkbox" checked={allChosen} disabled={pending !== null} onChange={(event) => { setSelected(event.target.checked ? new Set(advanceable.map((batch) => batch.id)) : new Set()); setChecks(null); }} /> <strong>Select all batches that can advance</strong></label> : null}
        <div>
          {batches.map((batch) => (
            <div className="record-row batch-row" key={batch.id}>
              <label className="checkbox-row">
                <input type="checkbox" aria-label={`Select ${batch.label}`} checked={selected.has(batch.id)} disabled={!batch.next || pending !== null} onChange={(event) => toggle(batch.id, event.target.checked)} />
                <span><strong>{batch.label}</strong><span className="record-subtitle">{batch.current}</span></span>
              </label>
              {batch.next ? <Button variant="secondary" disabled={pending !== null} onClick={() => void advanceOne(batch)}>{pending === batch.id ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />} Advance to {batch.next.name}</Button> : <span className="record-subtitle">Final semester</span>}
            </div>
          ))}
        </div>
        {selected.size ? <div className="request-actions"><Button disabled={pending !== null} onClick={() => void preview()}>{pending === "preview" ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />} Preview {selected.size} {selected.size === 1 ? "batch" : "batches"}</Button><Button variant="ghost" disabled={pending !== null} onClick={() => { setSelected(new Set()); setChecks(null); }}>Clear</Button></div> : null}
        {checks ? (
          <>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead><tr><th>Batch</th><th>Semester</th><th>Students</th><th>Open invitations</th><th>Status</th></tr></thead>
                <tbody>{checks.map((check) => (
                  <tr key={check.batchId}><td>{check.programName} {check.label}</td><td>{check.current ?? "—"} → {check.next?.name ?? "—"}</td><td>{check.students}</td><td>{check.invites}</td><td>{check.blocker ? <span className="status-chip warning">{check.blocker}</span> : <span className="status-chip success">Ready</span>}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <Button disabled={pending !== null || !ready.length} onClick={() => void advanceReady()}>{pending === "advance" ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />} {ready.length ? `Advance ${ready.length} ready ${ready.length === 1 ? "batch" : "batches"}` : "No batch is ready"}</Button>
          </>
        ) : null}
        {results ? (
          <ul className="advance-results" role="status">
            {results.map((result) => <li key={result.batchId}>{result.status === "ADVANCED" ? <CheckCircle2 size={17} aria-hidden /> : <X size={17} aria-hidden />} <strong>{result.label}</strong> {result.status === "ADVANCED" ? `moved to ${result.termName}: ${result.students} ${result.students === 1 ? "student" : "students"}, ${result.invitesMoved} open ${result.invitesMoved === 1 ? "invitation" : "invitations"}.` : `skipped: ${result.reason}`}</li>)}
          </ul>
        ) : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </div>
    </section>
  );
}
