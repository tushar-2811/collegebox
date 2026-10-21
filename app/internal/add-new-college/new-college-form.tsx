"use client";

import { ArrowRight, Building2, Check, Copy, Download, FileJson, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

const catalogTemplate = {
  programs: [{
    name: "B.Tech",
    code: "BTECH",
    durationYears: 4,
    semesters: Array.from({ length: 8 }, (_, index) => ({ number: index + 1, name: `Semester ${index + 1}` })),
    domains: [
      { name: "Computer Science", code: "CSE", classes: [{ name: "CSE-1", code: "CSE-1" }, { name: "CSE-2", code: "CSE-2" }] },
      { name: "Electronics and Communication", code: "ECE", classes: [{ name: "ECE-1", code: "ECE-1" }, { name: "ECE-2", code: "ECE-2" }] },
    ],
    subjects: [{ name: "Operating Systems", code: "OS-2212" }],
    batches: [{ startYear: 2026, activeSemesterNumber: 1 }],
  }],
};

type CatalogPreview = { programs: number; terms: number; batches: number; subjects: number; classes: number };
type CreationResult = {
  institutionId: string;
  name: string;
  slug: string;
  programs: number;
  batches: number;
  terms: number;
  subjects: number;
  invitation: { id: string; inviteUrl: string; expiresAt: string };
};

function toRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function listLength(value: unknown) {
  return Array.isArray(value) ? value.length : 0;
}

function summarizeCatalog(value: unknown): CatalogPreview | null {
  const root = toRecord(value);
  if (!root || !Array.isArray(root.programs) || root.programs.length === 0) return null;
  const programs = root.programs.map(toRecord);
  if (programs.some((program) => !program)) return null;
  return programs.reduce<CatalogPreview>((total, program) => {
    const domains = Array.isArray(program?.domains) ? program.domains.map(toRecord) : [];
    return {
      programs: total.programs + 1,
      terms: total.terms + listLength(program?.semesters),
      batches: total.batches + listLength(program?.batches),
      subjects: total.subjects + listLength(program?.subjects),
      classes: total.classes + domains.reduce((count, domain) => count + listLength(domain?.classes), 0),
    };
  }, { programs: 0, terms: 0, batches: 0, subjects: 0, classes: 0 });
}

function slugify(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100);
}

export function NewCollegeForm() {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [firstAdminEmail, setFirstAdminEmail] = useState("");
  const [catalog, setCatalog] = useState<Record<string, unknown> | null>(null);
  const [preview, setPreview] = useState<CatalogPreview | null>(null);
  const [result, setResult] = useState<CreationResult | null>(null);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function changeName(value: string) {
    setName(value);
    if (!slugEdited) setSlug(slugify(value));
  }

  async function loadCatalog(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    setNotice(null);
    setCatalog(null);
    setPreview(null);
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (file.size > 25_000) {
      setError("Choose a catalog JSON file smaller than 25 KB.");
      event.currentTarget.value = "";
      return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const summary = summarizeCatalog(parsed);
      const root = toRecord(parsed);
      if (!summary || !root) throw new Error("The file must contain a non-empty programs array.");
      setCatalog(root);
      setPreview(summary);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Choose a valid academic catalog JSON file.");
      event.currentTarget.value = "";
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalog) return;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/internal/colleges", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, slug, timezone, firstAdminEmail, catalog }),
      });
      const body = await response.json() as CreationResult & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "The college could not be created.");
      setResult(body);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The college could not be created.");
    } finally {
      setPending(false);
    }
  }

  async function copyInvite() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.invitation.inviteUrl);
      setCopied(true);
      setNotice("Admin invitation copied. Share it privately with the invited Google account.");
    } catch {
      setError("Clipboard access was blocked. Select the invitation link and copy it manually.");
    }
  }

  if (result) {
    return <div className="form-grid">
      <div className="info-panel college-created-panel" role="status">
        <h3><Check size={17} /> College created and ready</h3>
        <p>{result.name} is active with its academic catalog. It can now appear in student college search.</p>
        <p>{result.programs} programs · {result.terms} semesters · {result.batches} batches · {result.subjects} subjects</p>
      </div>
      <div className="field">
        <label htmlFor="first-admin-link">Private first-admin invitation</label>
        <input className="input" id="first-admin-link" value={result.invitation.inviteUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
        <span className="field-help">One use · expires {new Date(result.invitation.expiresAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })} · must be accepted using the invited Google email.</span>
      </div>
      <div className="page-actions">
        <Button onClick={() => void copyInvite()}>{copied ? <Check size={17} /> : <Copy size={17} />} {copied ? "Copied" : "Copy admin link"}</Button>
        <Link className="button button-secondary" href="/platform"><Building2 size={17} /> Platform operations</Link>
      </div>
      {notice ? <p role="status" className="field-hint">{notice}</p> : null}
      {error ? <p role="alert" className="form-error">{error}</p> : null}
      <p className="field-hint">Save the link now. For security, CollegeBox stores only its hash and cannot show this exact link again later.</p>
    </div>;
  }

  return <form className="form-grid" onSubmit={(event) => void submit(event)}>
    <div className="two-column-fields">
      <div className="field full-field"><label htmlFor="college-name">College or institution name</label><input className="input" id="college-name" value={name} onChange={(event) => changeName(event.target.value)} autoComplete="organization" minLength={3} maxLength={160} required /></div>
      <div className="field"><label htmlFor="college-slug">College URL slug</label><input className="input" id="college-slug" value={slug} onChange={(event) => { setSlugEdited(true); setSlug(slugify(event.target.value)); }} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={100} required /><span className="field-help">Lowercase letters, numbers, and hyphens.</span></div>
      <div className="field"><label htmlFor="college-timezone">Timezone</label><input className="input" id="college-timezone" value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Asia/Kolkata" required /><span className="field-help">Use an IANA timezone, for example Asia/Kolkata.</span></div>
      <div className="field full-field"><label htmlFor="first-admin-email">First admin’s Google email</label><input className="input" id="first-admin-email" type="email" autoComplete="email" value={firstAdminEmail} onChange={(event) => setFirstAdminEmail(event.target.value)} required /><span className="field-help">The admin must sign in with this exact Google account. We do not send email.</span></div>
    </div>

    <section className="surface catalog-provision-section">
      <div className="surface-header"><h2><FileJson size={18} /> Initial academic catalog</h2><a className="button button-secondary" download="collegebox-academic-catalog-template.json" href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(catalogTemplate, null, 2))}`}><Download size={16} /> Download template</a></div>
      <div className="surface-body form-grid">
        <p className="field-hint">Upload the verified catalog before creating the college. It needs programs, semesters, domains/classes, subjects, and at least one batch per program.</p>
        <div className="field"><label htmlFor="college-catalog">Academic catalog JSON</label><input className="input" id="college-catalog" type="file" accept=".json,application/json" onChange={(event) => void loadCatalog(event)} disabled={pending} /><span className="field-help">Maximum 25 KB. The server validates semester count, class placement, batch duration, and duplicate codes.</span></div>
        {preview ? <div className="catalog-preview" role="status"><strong>Catalog parsed</strong><span>{preview.programs} programs · {preview.terms} semesters · {preview.batches} batches · {preview.subjects} subjects · {preview.classes} classes</span></div> : null}
      </div>
    </section>

    {error ? <div className="info-panel danger" role="alert"><h3>College not created</h3><p>{error}</p></div> : null}
    {notice ? <p role="status" className="field-hint">{notice}</p> : null}
    <p className="field-hint">Creation is atomic: the college, catalog, first-admin invite, and audit entries are saved together or not at all.</p>
    <Button size="large" type="submit" disabled={pending || !catalog || !name.trim() || !slug || !firstAdminEmail.trim()}>{pending ? <LoaderCircle className="spin" size={18} /> : <Building2 size={18} />} Create college and admin link <ArrowRight size={18} /></Button>
  </form>;
}
