"use client";

import { ArrowRight, LoaderCircle, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

type CatalogOption = { id: string; label: string };
type BatchOption = CatalogOption & { startYear: number; endYear: number; activeSemester: CatalogOption };
type ProgramOption = CatalogOption & { durationYears: number };
type DomainOption = CatalogOption & { code: string };

export function OnboardingClient({
  name,
  email,
  initialInstitutions,
}: {
  name: string;
  email: string;
  initialInstitutions: CatalogOption[];
}) {
  const router = useRouter();
  const searchController = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collegeQuery, setCollegeQuery] = useState("");
  const [collegeResultsOpen, setCollegeResultsOpen] = useState(false);
  const [institutions, setInstitutions] = useState(initialInstitutions);
  const [programs, setPrograms] = useState<ProgramOption[]>([]);
  const [domains, setDomains] = useState<DomainOption[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [classes, setClasses] = useState<CatalogOption[]>([]);
  const [institutionId, setInstitutionId] = useState("");
  const [programId, setProgramId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [domainId, setDomainId] = useState("");
  const [classId, setClassId] = useState("");
  const [activeSemester, setActiveSemester] = useState("");

  async function requestOptions(resource: string, parameters: Record<string, string> = {}) {
    const search = new URLSearchParams({ resource, ...parameters });
    const response = await fetch(`/api/v1/onboarding/options?${search}`, { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as { error?: string; options?: CatalogOption[] } | null;
    if (!response.ok) throw new Error(body?.error ?? "Academic options could not be loaded.");
    return body?.options ?? [];
  }

  function resetAfterInstitution() {
    setPrograms([]);
    setDomains([]);
    setBatches([]);
    setClasses([]);
    setProgramId("");
    setBatchId("");
    setDomainId("");
    setClassId("");
    setActiveSemester("");
  }

  async function searchColleges(value: string) {
    setCollegeQuery(value);
    setCollegeResultsOpen(true);
    if (institutionId) {
      setInstitutionId("");
      resetAfterInstitution();
    }
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    try {
      const search = new URLSearchParams({ resource: "institutions", q: value });
      const response = await fetch(`/api/v1/onboarding/options?${search}`, { cache: "no-store", signal: controller.signal });
      const body = (await response.json().catch(() => null)) as { error?: string; options?: CatalogOption[] } | null;
      if (!response.ok) throw new Error(body?.error ?? "Registered colleges could not be loaded.");
      setInstitutions(body?.options ?? []);
    } catch (searchError) {
      if ((searchError as { name?: string }).name !== "AbortError") setError(searchError instanceof Error ? searchError.message : "Registered colleges could not be loaded.");
    }
  }

  async function chooseInstitution(nextInstitutionId: string) {
    setInstitutionId(nextInstitutionId);
    resetAfterInstitution();
    setError(null);
    if (!nextInstitutionId) return;
    setLoading("institution");
    try {
      setPrograms(await requestOptions("programs", { institutionId: nextInstitutionId }) as ProgramOption[]);
    } catch (catalogError) {
      setError(catalogError instanceof Error ? catalogError.message : "College details could not be loaded.");
    } finally {
      setLoading(null);
    }
  }

  async function chooseProgram(nextProgramId: string) {
    setProgramId(nextProgramId);
    setDomains([]);
    setBatches([]);
    setClasses([]);
    setBatchId("");
    setDomainId("");
    setClassId("");
    setActiveSemester("");
    setError(null);
    if (!nextProgramId) return;
    setLoading("program");
    try {
      const [nextDomains, nextBatches] = await Promise.all([
        requestOptions("domains", { institutionId, programId: nextProgramId }),
        requestOptions("batches", { institutionId, programId: nextProgramId }),
      ]);
      setDomains(nextDomains as DomainOption[]);
      setBatches(nextBatches as BatchOption[]);
    } catch (catalogError) {
      setError(catalogError instanceof Error ? catalogError.message : "Batch options could not be loaded.");
    } finally {
      setLoading(null);
    }
  }

  async function chooseBatch(nextBatchId: string) {
    setBatchId(nextBatchId);
    setActiveSemester(batches.find((batch) => batch.id === nextBatchId)?.activeSemester.label ?? "");
  }

  async function chooseDomain(nextDomainId: string) {
    setDomainId(nextDomainId);
    setClasses([]);
    setClassId("");
    setError(null);
    if (!nextDomainId) return;
    setLoading("domain");
    try {
      setClasses(await requestOptions("classes", { institutionId, programId, domainId: nextDomainId }));
    } catch (catalogError) {
      setError(catalogError instanceof Error ? catalogError.message : "Class options could not be loaded.");
    } finally {
      setLoading(null);
    }
  }

  function selectInstitution(option: CatalogOption) {
    setCollegeQuery(option.label);
    setCollegeResultsOpen(false);
    void chooseInstitution(option.id);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const form = new FormData(event.currentTarget);
      const response = await fetch("/api/v1/onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; redirectTo?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "Your profile could not be saved.");
      router.push(body?.redirectTo ?? "/student");
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Your profile could not be saved.");
      setPending(false);
    }
  }

  const catalogComplete = Boolean(institutionId && programId && batchId && domainId && classId && activeSemester);

  return <form className="form-grid" onSubmit={submit}>
    <div className="two-column-fields">
      <div className="field"><label htmlFor="fullName">Full name</label><input className="input" id="fullName" name="fullName" defaultValue={name} required minLength={2} /></div>
      <div className="field"><label htmlFor="email">Google email</label><input className="input" id="email" value={email} disabled /></div>
      <div className="field"><label htmlFor="dateOfBirth">Date of birth</label><input className="input" id="dateOfBirth" name="dateOfBirth" type="date" required /></div>
      <div className="field"><label htmlFor="gender">Gender <span className="field-help">Optional</span></label><select className="select" id="gender" name="gender" defaultValue="prefer-not"><option value="female">Female</option><option value="male">Male</option><option value="non-binary">Non-binary</option><option value="self-described">Self-described</option><option value="prefer-not">Prefer not to say</option></select></div>
      <div className="field full-field"><label htmlFor="rollNumber">Roll or enrollment number</label><input className="input" id="rollNumber" name="rollNumber" required /></div>

      <div className="field full-field"><label htmlFor="collegeSearch">Registered college</label><div className="catalog-combobox" onFocus={() => setCollegeResultsOpen(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setCollegeResultsOpen(false); }}><div className="catalog-search"><Search aria-hidden="true" size={18} /><input className="input" id="collegeSearch" type="search" role="combobox" aria-expanded={collegeResultsOpen} aria-controls="college-results" aria-autocomplete="list" autoComplete="off" placeholder="Search registered colleges" value={collegeQuery} onChange={(event) => void searchColleges(event.target.value)} required /></div>{collegeResultsOpen ? <div className="catalog-results" id="college-results" role="listbox">{institutions.length ? institutions.map((institution) => <button type="button" role="option" aria-selected={institution.id === institutionId} key={institution.id} onClick={() => selectInstitution(institution)}>{institution.label}</button>) : <span>No registered colleges found.</span>}</div> : null}</div><input type="hidden" name="institutionId" value={institutionId} /><span className="field-help">Search and select one college already registered with CollegeBox.</span></div>
      <div className="field"><label htmlFor="programId">Course or program</label><select className="select" id="programId" name="programId" value={programId} onChange={(event) => void chooseProgram(event.target.value)} disabled={!institutionId || loading === "institution"} required><option value="">{loading === "institution" ? "Loading courses…" : "Select a course"}</option>{programs.map((program) => <option key={program.id} value={program.id}>{program.label}</option>)}</select></div>
      <div className="field"><label htmlFor="domainId">Domain or specialization</label><select className="select" id="domainId" name="domainId" value={domainId} onChange={(event) => void chooseDomain(event.target.value)} disabled={!programId || loading === "program"} required><option value="">{loading === "program" ? "Loading domains…" : "Select a domain"}</option>{domains.map((domain) => <option key={domain.id} value={domain.id}>{domain.label}</option>)}</select></div>
      <div className="field"><label htmlFor="batchId">Active batch</label><select className="select" id="batchId" name="batchId" value={batchId} onChange={(event) => void chooseBatch(event.target.value)} disabled={!programId || loading === "program"} required><option value="">{loading === "program" ? "Loading batches…" : "Select a batch"}</option>{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.startYear}–{batch.endYear}</option>)}</select></div>
      <div className="field"><label htmlFor="classId">Class</label><select className="select" id="classId" name="classId" value={classId} onChange={(event) => setClassId(event.target.value)} disabled={!domainId || loading === "domain"} required><option value="">{loading === "domain" ? "Loading classes…" : "Select a class"}</option>{classes.map((classOption) => <option key={classOption.id} value={classOption.id}>{classOption.label}</option>)}</select></div>
      <div className="field"><label htmlFor="activeSemester">Active semester</label><input className="input" id="activeSemester" value={activeSemester} placeholder="Selected from your batch" readOnly /><span className="field-help">Your college controls the active semester for each batch.</span></div>
    </div>
    {initialInstitutions.length === 0 ? <div className="info-panel warning"><h3>No registered colleges yet</h3><p>A CollegeBox administrator must approve a college and add its academic catalog before students can register.</p></div> : null}
    {error ? <div className="info-panel danger" role="alert"><h3>Profile not ready</h3><p>{error}</p></div> : null}
    <Button size="large" type="submit" disabled={pending || !catalogComplete}>{pending ? <LoaderCircle className="spin" size={18} /> : null} Finish setup <ArrowRight size={18} /></Button>
  </form>;
}
