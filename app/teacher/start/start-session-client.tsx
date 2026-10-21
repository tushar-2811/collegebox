"use client";

import { CheckCircle2, Crosshair, Inbox, LoaderCircle, MapPin, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProductShell } from "@/components/product-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import type { TeacherClassOption } from "@/lib/data/live";

type LocationReading = { latitude: number; longitude: number; accuracyMetres: number; capturedAt: string };
type SelectOption = { id: string; label: string };

function uniqueOptions(options: SelectOption[]) {
  return [...new Map(options.map((option) => [option.id, option])).values()];
}

export function StartSessionClient({ options, shellUser }: { options: TeacherClassOption[]; shellUser: { name: string; detail: string; initials: string } }) {
  const router = useRouter();
  const initial = options[0];
  const [programId, setProgramId] = useState(initial?.programId ?? "");
  const [batchId, setBatchId] = useState(initial?.batchId ?? "");
  const [termId, setTermId] = useState(initial?.termId ?? "");
  const [classId, setClassId] = useState(initial?.classId ?? "");
  const [duration, setDuration] = useState(5);
  const [location, setLocation] = useState<LocationReading | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [manualReason, setManualReason] = useState("");
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "locating" | "starting">("idle");
  const [error, setError] = useState<string | null>(null);

  const programs = uniqueOptions(options.map((option) => ({ id: option.programId, label: option.programName })));
  const batches = uniqueOptions(options.filter((option) => option.programId === programId).map((option) => ({ id: option.batchId, label: option.batchLabel })));
  const terms = uniqueOptions(options.filter((option) => option.programId === programId && option.batchId === batchId).map((option) => ({ id: option.termId, label: option.termName })));
  const classes = options.filter((option) => option.programId === programId && option.batchId === batchId && option.termId === termId);
  const selectedClass = classes.find((option) => option.classId === classId);

  function chooseProgram(nextProgramId: string) {
    setRequestKey(null);
    const next = options.find((option) => option.programId === nextProgramId);
    setProgramId(nextProgramId);
    setBatchId(next?.batchId ?? "");
    setTermId(next?.termId ?? "");
    setClassId(next?.classId ?? "");
  }

  function chooseBatch(nextBatchId: string) {
    setRequestKey(null);
    const next = options.find((option) => option.programId === programId && option.batchId === nextBatchId);
    setBatchId(nextBatchId);
    setTermId(next?.termId ?? "");
    setClassId(next?.classId ?? "");
  }

  function chooseTerm(nextTermId: string) {
    setRequestKey(null);
    const next = options.find((option) => option.programId === programId && option.batchId === batchId && option.termId === nextTermId);
    setTermId(nextTermId);
    setClassId(next?.classId ?? "");
  }

  function captureLocation() {
    setRequestKey(null);
    setState("locating");
    setError(null);
    if (!navigator.geolocation) {
      setError("This browser does not provide location access.");
      setState("idle");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyMetres: position.coords.accuracy, capturedAt: new Date().toISOString() });
        setState("idle");
      },
      () => {
        setError("Location permission is required before opening attendance.");
        setState("idle");
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 },
    );
  }

  async function start() {
    if ((!manualMode && !location) || (manualMode && manualReason.trim().length < 2) || !selectedClass) return;
    setState("starting");
    setError(null);
    const identifier = requestKey ?? crypto.randomUUID();
    setRequestKey(identifier);
    try {
    const response = await fetch("/api/v1/sessions", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": identifier },
      body: JSON.stringify({ programId, batchId, termId, classId, durationMinutes: duration, location: manualMode ? null : location, ...(manualMode ? { manualReason } : {}) }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; id?: string } | null;
    if (!response.ok || !body?.id) {
      setError(body?.error ?? "Session could not be started.");
      setState("idle");
      return;
    }
    router.push(`/teacher/session/${body.id}`);
    router.refresh();
    } catch {
      setError("Connection lost. Retry to recover the same session.");
      setState("idle");
    }
  }

  return <ProductShell role="teacher" context="New attendance session" user={shellUser}>
    <div className="flow-shell wide-flow">
      <div className="page-heading"><div><span className="eyebrow">New session</span><h1>Set the class.<br />Open the room.</h1><p>Select an active program, batch, semester, and exact class from your college catalog.</p></div></div>
      {options.length === 0 ? <section className="surface empty-state"><div><span className="empty-state-icon"><Inbox size={26} /></span><h3>No active classes</h3><p>Ask your college administrator to configure an active program, batch, semester, and class.</p><ButtonLink href="/teacher">Back to dashboard</ButtonLink></div></section> : <section className="surface">
        <div className="surface-body form-grid session-setup-grid">
          <div className="session-selector-grid">
            <div className="field"><label htmlFor="program">Program</label><select className="select" id="program" value={programId} onChange={(event) => chooseProgram(event.target.value)}>{programs.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></div>
            <div className="field"><label htmlFor="batch">Batch</label><select className="select" id="batch" value={batchId} onChange={(event) => chooseBatch(event.target.value)}>{batches.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></div>
            <div className="field"><label htmlFor="term">Active semester</label><select className="select" id="term" value={termId} onChange={(event) => chooseTerm(event.target.value)}>{terms.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select><span className="field-hint">Controlled by the selected batch.</span></div>
            <div className="field"><label htmlFor="class">Class</label><select className="select" id="class" value={classId} onChange={(event) => setClassId(event.target.value)}>{classes.map((option) => <option value={option.classId} key={option.classId}>{[option.classCode, option.className !== option.classCode ? option.className : null, option.domainName].filter(Boolean).join(" · ")}</option>)}</select></div>
          </div>
          <div className="field session-duration-field"><label htmlFor="duration">Check-in window</label><select className="select" id="duration" value={duration} onChange={(event) => setDuration(Number(event.target.value))}><option value={5}>5 minutes</option><option value={8}>8 minutes</option><option value={10}>10 minutes</option><option value={15}>15 minutes</option></select></div>
          <label className="field"><span><input type="checkbox" checked={manualMode} onChange={(event) => { setManualMode(event.target.checked); setRequestKey(null); }} disabled={state !== "idle"} /> Manual attendance</span></label>
          {manualMode ? <div className="field"><label htmlFor="manualReason">Reason</label><input className="input" id="manualReason" value={manualReason} onChange={(event) => { setManualReason(event.target.value); setRequestKey(null); }} minLength={2} maxLength={200} required /></div> : <div className="capture-row"><div><h3>Classroom location</h3><p>Captured only for this session; exact evidence expires after 30 days.</p></div><Button variant={location ? "secondary" : "primary"} onClick={captureLocation} disabled={state !== "idle"}>{state === "locating" ? <LoaderCircle className="spin" size={18} /> : location ? <CheckCircle2 size={18} /> : <Crosshair size={18} />}{location ? `Captured · ±${Math.round(location.accuracyMetres)} m` : "Capture location"}</Button></div>}
          {error ? <div className="info-panel danger" role="alert"><h3>Session not ready</h3><p>{error}</p></div> : null}
          <Button size="large" disabled={(!manualMode && !location) || (manualMode && manualReason.trim().length < 2) || !selectedClass || state !== "idle"} onClick={start}>{state === "starting" ? <LoaderCircle className="spin" size={19} /> : <Play size={19} />} Start attendance session</Button>
        </div>
      </section>}
      <div className="info-panel"><h3><MapPin size={15} /> Exact-class attendance</h3><p>Only approved students enrolled in the selected program, batch, semester, and class are added to this session.</p></div>
    </div>
  </ProductShell>;
}
