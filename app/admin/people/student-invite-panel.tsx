"use client";

import { Download, FileSpreadsheet, LoaderCircle, Mail, Search } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { TeacherClassOption } from "@/lib/data/live";

type PreviewRow = { fullName: string; email: string; rollNumber: string; status: string };
type IssuedRow = PreviewRow & { inviteUrl: string };

export function StudentInvitePanel({ options, emailReady }: { options: TeacherClassOption[]; emailReady: boolean }) {
  const router = useRouter();
  const [selection, setSelection] = useState(options[0] ? `${options[0].batchId}:${options[0].classId}` : "");
  const [csvText, setCsvText] = useState("");
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [issued, setIssued] = useState<IssuedRow[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [sendEmail, setSendEmail] = useState(emailReady);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const selected = options.find((option) => `${option.batchId}:${option.classId}` === selection);

  async function process(dryRun: boolean) {
    if (!selected) return;
    setPending(true); setError(null); setNotice(null);
    try {
      const response = await fetch("/api/v1/student-invites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ csvText, programId: selected.programId, batchId: selected.batchId, domainId: selected.domainId, classId: selected.classId, dryRun, rosterConfirmed: confirmed, sendEmail }) });
      const body = await response.json() as { error?: string; rows?: PreviewRow[]; issued?: IssuedRow[]; skipped?: number };
      if (body.rows) setRows(body.rows);
      if (!response.ok) throw new Error(body.error ?? "Roster could not be processed.");
      if (body.issued) { setIssued(body.issued); setRows([]); setConfirmed(false); setNotice(`${body.issued.length} invitations created; ${body.skipped ?? 0} existing accounts or invitations skipped.`); router.refresh(); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(false); }
  }

  function downloadLinks() {
    const cell = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const csv = [["email", "inviteUrl"], ...issued.map((row) => [row.email, row.inviteUrl])].map((row) => row.map(cell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "collegebox-private-student-invitations.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  return <section className="surface"><div className="surface-header"><h2><FileSpreadsheet size={18} /> Invite students</h2><a className="button button-ghost" download="student-roster.csv" href="data:text/csv;charset=utf-8,fullName%2Cemail%2CrollNumber%2ClabGroup%0AJane%20Student%2Cjane%40example.com%2C0012%2CG1"><Download size={17} /> CSV template</a></div><div className="surface-body form-grid">
    <div className="field"><label htmlFor="rosterClass">Class and batch</label><select id="rosterClass" className="select" value={selection} disabled={pending || !options.length} onChange={(event) => { setSelection(event.target.value); setRows([]); setIssued([]); setConfirmed(false); }}>{options.map((option) => <option key={`${option.batchId}:${option.classId}`} value={`${option.batchId}:${option.classId}`}>{[option.programName, option.batchLabel, option.termName, option.domainName, option.className].join(" / ")}</option>)}</select></div>
    <div className="field"><label htmlFor="rosterFile">Roster CSV</label><input className="input" id="rosterFile" type="file" accept=".csv,text/csv" disabled={pending} onChange={(event) => { const file = event.target.files?.[0]; setRows([]); setIssued([]); setConfirmed(false); if (!file) { setCsvText(""); return; } if (file.size > 25_000) { setError("Use a CSV under 25 KB with at most 100 students."); setCsvText(""); return; } void file.text().then((text) => { setCsvText(text); setError(null); }).catch(() => setError("File could not be read.")); }} /></div>
    <label className="field"><span><input type="checkbox" checked={sendEmail} disabled={!emailReady || pending} onChange={(event) => setSendEmail(event.target.checked)} /> Email invitations</span></label>
    <Button variant="secondary" disabled={pending || !csvText || !selected} onClick={() => void process(true)}>{pending ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />} Preview roster</Button>
    {rows.length ? <><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Google email</th><th>Roll</th><th>Status</th></tr></thead><tbody>{rows.map((row) => <tr key={row.email}><td>{row.fullName}</td><td>{row.email}</td><td>{row.rollNumber}</td><td>{row.status.replaceAll("_", " ")}</td></tr>)}</tbody></table></div><label className="field"><span><input type="checkbox" checked={confirmed} disabled={pending} onChange={(event) => setConfirmed(event.target.checked)} /> Verified against the college roster</span></label><Button disabled={pending || !confirmed || !rows.some((row) => row.status === "READY") || rows.some((row) => row.status.endsWith("CONFLICT"))} onClick={() => void process(false)}><Mail size={17} /> {sendEmail ? "Send student invitations" : "Create student invitation links"}</Button></> : null}
    {error ? <p className="form-error" role="alert">{error}</p> : null}{notice ? <p role="status">{notice}</p> : null}{issued.length ? <Button variant="secondary" onClick={downloadLinks}><Download size={17} /> Download private invitation links</Button> : null}
  </div></section>;
}