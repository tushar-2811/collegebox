"use client";

import { Download, LoaderCircle, Mail, Search, UsersRound } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { downloadWorkbook, readRosterFile, XLSX_ACCEPT } from "./roster-file";

type PreviewRow = { fullName: string; employeeId: string; phoneNumber: string; email: string; designation: string; status: string };
type IssuedRow = PreviewRow & { inviteUrl: string };

// Invites many teachers at once from an Excel sheet; their details are prefilled when they complete onboarding.
export function TeacherInvitePanel({ emailReady }: { emailReady: boolean }) {
  const router = useRouter();
  const [fileBase64, setFileBase64] = useState("");
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [issued, setIssued] = useState<IssuedRow[]>([]);
  const [linksWorkbook, setLinksWorkbook] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [sendEmail, setSendEmail] = useState(emailReady);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function process(dryRun: boolean) {
    setPending(true); setError(null); setNotice(null);
    try {
      const response = await fetch("/api/v1/teacher-invites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fileBase64, dryRun, rosterConfirmed: confirmed, sendEmail }) });
      const body = await response.json() as { error?: string; rows?: PreviewRow[]; issued?: IssuedRow[]; skipped?: number; linksWorkbook?: string };
      if (body.rows) setRows(body.rows);
      if (!response.ok) throw new Error(body.error ?? "The teacher sheet could not be processed.");
      if (body.issued) { setIssued(body.issued); setLinksWorkbook(body.linksWorkbook ?? ""); setRows([]); setConfirmed(false); setNotice(`${body.issued.length} invitations created; ${body.skipped ?? 0} existing teachers or invitations skipped.`); router.refresh(); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(false); }
  }

  return <section className="surface"><div className="surface-header"><h2><UsersRound size={18} /> Invite teachers from Excel</h2><a className="button button-ghost" href="/api/v1/teacher-invites" download="collegebox-teacher-roster.xlsx"><Download size={17} /> Excel template</a></div><div className="surface-body form-grid">
    <div className="field"><label htmlFor="teacherRosterFile">Teacher Excel file</label><input className="input" id="teacherRosterFile" type="file" accept={XLSX_ACCEPT} disabled={pending} onChange={(event) => { const file = event.target.files?.[0]; setRows([]); setIssued([]); setConfirmed(false); setFileBase64(""); if (!file) return; void readRosterFile(file, "teachers").then((result) => { if ("error" in result) setError(result.error); else { setFileBase64(result.fileBase64); setError(null); } }); }} /><small>Columns: Full name, Employee ID, Phone number, Email, Designation. Up to 100 teachers.</small></div>
    <label className="field"><span><input type="checkbox" checked={sendEmail} disabled={!emailReady || pending} onChange={(event) => setSendEmail(event.target.checked)} /> Email invitations</span></label>
    <Button variant="secondary" disabled={pending || !fileBase64} onClick={() => void process(true)}>{pending ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />} Preview teachers</Button>
    {rows.length ? <><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Employee ID</th><th>Phone</th><th>Email</th><th>Designation</th><th>Status</th></tr></thead><tbody>{rows.map((row) => <tr key={row.email}><td>{row.fullName}</td><td>{row.employeeId}</td><td>{row.phoneNumber}</td><td>{row.email}</td><td>{row.designation}</td><td>{row.status.replaceAll("_", " ")}</td></tr>)}</tbody></table></div><label className="field"><span><input type="checkbox" checked={confirmed} disabled={pending} onChange={(event) => setConfirmed(event.target.checked)} /> Verified against the college staff records</span></label><Button disabled={pending || !confirmed || !rows.some((row) => row.status === "READY") || rows.some((row) => row.status.endsWith("CONFLICT"))} onClick={() => void process(false)}><Mail size={17} /> {sendEmail ? "Send teacher invitations" : "Create teacher invitation links"}</Button></> : null}
    {error ? <p className="form-error" role="alert">{error}</p> : null}{notice ? <p role="status">{notice}</p> : null}{issued.length && linksWorkbook ? <Button variant="secondary" onClick={() => downloadWorkbook(linksWorkbook, "collegebox-private-teacher-invitations.xlsx")}><Download size={17} /> Download private invitation links</Button> : null}
  </div></section>;
}
