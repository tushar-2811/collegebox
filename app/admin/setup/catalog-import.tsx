"use client";

import { Download, FileUp, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

const template = { programs: [{ name: "Diploma", code: "DIP", durationYears: 1, semesters: [{ number: 1, name: "Semester 1" }, { number: 2, name: "Semester 2" }], domains: [{ name: "General", code: "GEN", classes: [{ name: "General 1", code: "G1" }] }], subjects: [{ name: "Foundation", code: "FD1" }], batches: [{ startYear: 2026, activeSemesterNumber: 1 }] }] };

export function CatalogImport() {
  const router = useRouter();
  const [payload, setPayload] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function submit() {
    setPending(true); setError(null); setNotice(null);
    try {
      const response = await fetch("/api/v1/academic-catalog", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json() as { error?: string; programs?: number; batches?: number };
      if (!response.ok) throw new Error(body.error ?? "Catalog could not be imported.");
      setNotice(`${body.programs} programs and ${body.batches} batches imported.`); setPayload(null); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(false); }
  }
  return <div className="form-grid"><a className="button button-secondary" download="collegebox-academic-catalog.json" href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(template, null, 2))}`}><Download size={17} /> Catalog template</a><div className="field"><label htmlFor="catalogFile">Verified academic catalog JSON</label><input className="input" id="catalogFile" type="file" accept=".json,application/json" disabled={pending} onChange={(event) => { setPayload(null); setNotice(null); const file = event.target.files?.[0]; if (!file) return; if (file.size > 25_000) { setError("Import catalog files under 25 KB, one program group at a time."); return; } void file.text().then((text) => { setPayload(JSON.parse(text)); setError(null); }).catch(() => setError("Choose a valid JSON catalog.")); }} /></div><Button disabled={pending || !payload} onClick={submit}>{pending ? <LoaderCircle className="spin" size={17} /> : <FileUp size={17} />} Import academic catalog</Button>{error ? <p className="form-error" role="alert">{error}</p> : null}{notice ? <p role="status">{notice}</p> : null}</div>;
}