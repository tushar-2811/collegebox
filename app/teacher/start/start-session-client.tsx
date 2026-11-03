"use client";

import { CheckCircle2, Crosshair, History, Inbox, LoaderCircle, MapPin, Play, RotateCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProductShell } from "@/components/product-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import type { RecentClassChoice, SubjectOption, TeacherClassOption } from "@/lib/data/live";
import { LOCATION_ACCURACY_LIMIT_METRES } from "@/lib/domain/attendance";
import { useLiveLocation } from "@/lib/location/live";
type SelectOption = { id: string; label: string };

function uniqueOptions(options: SelectOption[]) {
  return [...new Map(options.map((option) => [option.id, option])).values()];
}

export function StartSessionClient({ options, subjects, recent = [], shellUser }: { options: TeacherClassOption[]; subjects: Record<string, SubjectOption[]>; recent?: RecentClassChoice[]; shellUser: { name: string; detail: string; initials: string } }) {
  const router = useRouter();
  const initial = options[0];
  const [programId, setProgramId] = useState(initial?.programId ?? "");
  const [batchId, setBatchId] = useState(initial?.batchId ?? "");
  const [termId, setTermId] = useState(initial?.termId ?? "");
  const [classId, setClassId] = useState(initial?.classId ?? "");
  const [subjectId, setSubjectId] = useState("");
  const [sessionType, setSessionType] = useState<"LECTURE" | "LAB" | "">("");
  const [labGroupId, setLabGroupId] = useState("");
  const [duration, setDuration] = useState(5);
  // Read from the moment the page opens (when location is already allowed), while the teacher picks the class.
  const live = useLiveLocation();
  const location = live.reading;
  const [manualMode, setManualMode] = useState(false);
  const [requireCode, setRequireCode] = useState(false);
  const [manualReason, setManualReason] = useState("");
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "starting">("idle");
  const [error, setError] = useState<string | null>(null);
  const [openSessionId, setOpenSessionId] = useState<string | null>(null);

  const programs = uniqueOptions(options.map((option) => ({ id: option.programId, label: option.programName })));
  const batches = uniqueOptions(options.filter((option) => option.programId === programId).map((option) => ({ id: option.batchId, label: option.batchLabel })));
  const terms = uniqueOptions(options.filter((option) => option.programId === programId && option.batchId === batchId).map((option) => ({ id: option.termId, label: option.termName })));
  const classes = options.filter((option) => option.programId === programId && option.batchId === batchId && option.termId === termId);
  const selectedClass = classes.find((option) => option.classId === classId);
  const programSubjects = subjects[programId] ?? [];
  const selectedSubject = programSubjects.find((subject) => subject.id === subjectId);
  const labGroups = selectedClass?.labGroups ?? [];
  const chosenGroup = labGroups.find((group) => group.id === labGroupId);

  function chooseProgram(nextProgramId: string) {
    setRequestKey(null);
    const next = options.find((option) => option.programId === nextProgramId);
    setProgramId(nextProgramId);
    setSubjectId("");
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

  // Recent classes the teacher can still start: the class must still be offered (in its batch's current semester), the
  // subject still active, and a lab group still present.
  const quickChoices = recent.flatMap((choice) => {
    const option = options.find((candidate) => candidate.programId === choice.programId && candidate.batchId === choice.batchId && candidate.classId === choice.classId);
    const subject = (subjects[choice.programId] ?? []).find((candidate) => candidate.id === choice.subjectId);
    const group = choice.labGroupId ? option?.labGroups.find((candidate) => candidate.id === choice.labGroupId) : null;
    if (!option || !subject || (choice.labGroupId && !group)) return [];
    const label = [option.classCode || option.className, subject.name, choice.sessionType === "LAB" ? (group ? `Lab · ${group.name}` : "Lab") : "Lecture"].join(" · ");
    return [{ key: [option.termId, choice.classId, choice.subjectId, choice.sessionType, choice.labGroupId ?? ""].join(":"), label, option, choice }];
  }).filter((item, index, all) => all.findIndex((other) => other.key === item.key) === index);

  function applyChoice(item: (typeof quickChoices)[number]) {
    setRequestKey(null);
    setProgramId(item.option.programId);
    setBatchId(item.option.batchId);
    setTermId(item.option.termId);
    setClassId(item.option.classId);
    setSubjectId(item.choice.subjectId);
    setSessionType(item.choice.sessionType);
    setLabGroupId(item.choice.labGroupId ?? "");
  }
  const isChosen = (item: (typeof quickChoices)[number]) => programId === item.option.programId && batchId === item.option.batchId && termId === item.option.termId && classId === item.option.classId && subjectId === item.choice.subjectId && sessionType === item.choice.sessionType && labGroupId === (item.choice.labGroupId ?? "");

  const weakLocation = !manualMode && location !== null && location.accuracyMetres > LOCATION_ACCURACY_LIMIT_METRES;

  async function start() {
    if ((!manualMode && !location) || (manualMode && manualReason.trim().length < 2) || !selectedClass || !selectedSubject || !sessionType) return;
    setState("starting");
    setError(null);
    setOpenSessionId(null);
    // The reading is normally seconds old; one that went stale (a laptop that reads once) is read again first.
    let anchor = location;
    if (!manualMode) {
      anchor = await live.waitFor(LOCATION_ACCURACY_LIMIT_METRES, 5000).catch(() => null);
      if (!anchor) { setError("Couldn't read this device's location. Allow location for CollegeBox, or move near a window, and try again."); setState("idle"); return; }
    }
    const identifier = requestKey ?? crypto.randomUUID();
    setRequestKey(identifier);
    try {
    const response = await fetch("/api/v1/sessions", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": identifier },
      body: JSON.stringify({ programId, batchId, termId, classId, subjectId, sessionType, labGroupId: sessionType === "LAB" && labGroupId ? labGroupId : null, durationMinutes: duration, requireCode, location: manualMode ? null : anchor, ...(manualMode ? { manualReason } : {}) }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; id?: string; openSessionId?: string } | null;
    if (!response.ok || !body?.id) {
      setError(body?.error ?? "Session could not be started.");
      setOpenSessionId(body?.openSessionId ?? null);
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
      <div className="page-heading"><div><span className="eyebrow">New session</span><h1>Set the class.<br />Open the room.</h1><p>Select an active program, batch, semester, exact class, and the subject you are teaching.</p></div></div>
      {options.length === 0 ? <section className="surface empty-state"><div><span className="empty-state-icon"><Inbox size={26} /></span><h3>No active classes</h3><p>Ask your college administrator to configure an active program, batch, semester, and class.</p><ButtonLink href="/teacher">Back to dashboard</ButtonLink></div></section> : <section className="surface">
        <div className="surface-body form-grid session-setup-grid">
          {quickChoices.length ? (
            <div className="quick-start" role="group" aria-label="Start again">
              <span className="quick-start-label"><History size={16} aria-hidden /> Start again</span>
              <div className="quick-start-chips">
                {quickChoices.map((item) => <button key={item.key} type="button" className={`filter-chip${isChosen(item) ? " active" : ""}`} aria-pressed={isChosen(item)} onClick={() => applyChoice(item)}>{item.label}</button>)}
              </div>
            </div>
          ) : null}
          <div className="session-selector-grid">
            <div className="field"><label htmlFor="program">Program</label><select className="select" id="program" value={programId} onChange={(event) => chooseProgram(event.target.value)}>{programs.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></div>
            <div className="field"><label htmlFor="batch">Batch</label><select className="select" id="batch" value={batchId} onChange={(event) => chooseBatch(event.target.value)}>{batches.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></div>
            <div className="field"><label htmlFor="term">Active semester</label><select className="select" id="term" value={termId} onChange={(event) => chooseTerm(event.target.value)}>{terms.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select><span className="field-hint">Controlled by the selected batch.</span></div>
            <div className="field"><label htmlFor="class">Class</label><select className="select" id="class" value={classId} onChange={(event) => { setClassId(event.target.value); setLabGroupId(""); setRequestKey(null); }}>{classes.map((option) => <option value={option.classId} key={option.classId}>{[option.classCode, option.className !== option.classCode ? option.className : null, option.domainName].filter(Boolean).join(" · ")}</option>)}</select></div>
          </div>
          <div className="field">
            <label htmlFor="subject">Subject</label>
            {programSubjects.length ? (
              <select className="select" id="subject" value={subjectId} required onChange={(event) => { setSubjectId(event.target.value); setRequestKey(null); }}>
                <option value="" disabled>Choose the subject you are teaching</option>
                {programSubjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name} ({subject.code})</option>)}
              </select>
            ) : (
              <p className="form-error" role="status">This program has no active subjects yet. Ask your college administrator to add subjects to the academic catalog.</p>
            )}
          </div>
          <fieldset className="field session-type-field">
            <legend>Class type</legend>
            <div className="segmented" role="radiogroup" aria-label="Class type">
              {(["LECTURE", "LAB"] as const).map((type) => (
                <label key={type} className={sessionType === type ? "active" : undefined}>
                  <input type="radio" name="sessionType" value={type} checked={sessionType === type} onChange={() => { setSessionType(type); setRequestKey(null); }} />
                  {type === "LECTURE" ? "Lecture" : "Lab"}
                </label>
              ))}
            </div>
          </fieldset>
          {sessionType === "LAB" ? (
            <div className="field">
              <label htmlFor="labGroup">Lab group</label>
              <select className="select" id="labGroup" value={labGroupId} onChange={(event) => { setLabGroupId(event.target.value); setRequestKey(null); }}>
                <option value="">Whole class</option>
                {labGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
              {!labGroups.length ? <span className="field-hint">This class has no lab groups yet, so the lab includes the whole class. Your administrator can add groups in Academics.</span> : null}
              {chosenGroup && selectedClass && selectedClass.studentsWithoutGroup > 0 ? <p className="form-error" role="status">{selectedClass.studentsWithoutGroup} {selectedClass.studentsWithoutGroup === 1 ? "student" : "students"} in {selectedClass.className} {selectedClass.studentsWithoutGroup === 1 ? "isn't" : "aren't"} in a lab group yet and won&rsquo;t be on this {chosenGroup.name} roster.</p> : null}
            </div>
          ) : null}
          <div className="field session-duration-field"><label htmlFor="duration">Check-in window</label><select className="select" id="duration" value={duration} onChange={(event) => setDuration(Number(event.target.value))}><option value={5}>5 minutes</option><option value={8}>8 minutes</option><option value={10}>10 minutes</option><option value={15}>15 minutes</option></select></div>
          {manualMode ? null : <label className="checkbox-row"><input type="checkbox" checked={requireCode} onChange={(event) => { setRequireCode(event.target.checked); setRequestKey(null); }} disabled={state !== "idle"} /> <span>Students must type the code<span className="field-hint">Off: students in this class can also check in from the &ldquo;Class is live&rdquo; card on their home screen. Turn on if you suspect proxy check-ins; you can change it during the session.</span></span></label>}
          <label className="checkbox-row"><input type="checkbox" checked={manualMode} onChange={(event) => { setManualMode(event.target.checked); setRequestKey(null); }} disabled={state !== "idle"} /> <span>Manual attendance<span className="field-hint">You mark every student present or absent yourself; students don&rsquo;t check in. They only get a notification that attendance has started.</span></span></label>
          {manualMode ? <div className="field"><label htmlFor="manualReason">Reason</label><input className="input" id="manualReason" value={manualReason} onChange={(event) => { setManualReason(event.target.value); setRequestKey(null); }} minLength={2} maxLength={200} required /></div> : <div className="capture-row"><div><h3>Classroom location</h3><p>Captured only for this session; exact evidence expires after 30 days.</p></div><LocationStatus live={live} /></div>}
          {weakLocation ? <div className="info-panel warning" role="status"><h3>Weak signal, still improving</h3><p>Your reading is accurate to ±{Math.round(location!.accuracyMetres)} m; students are verified only within ±{LOCATION_ACCURACY_LIMIT_METRES} m. It keeps sharpening by itself: move near a window or open area, or use a phone instead of a laptop.</p><Button variant="secondary" onClick={live.restart} disabled={state !== "idle"}><RotateCw size={17} /> Read again</Button></div> : null}
          {!manualMode && live.status === "blocked" ? <div className="info-panel danger" role="alert"><h3>Location is blocked</h3><p>Allow location for CollegeBox in your browser or phone settings, then tap Allow location. Or turn on Manual attendance.</p></div> : null}
          {error ? <div className="info-panel danger" role="alert"><h3>Session not ready</h3><p>{error}</p>{openSessionId ? <Link className="button button-secondary" href={`/teacher/session/${openSessionId}`}>Open my running session</Link> : null}</div> : null}
          <div className="action-dock-phone single"><Button size="large" disabled={(!manualMode && !location) || (manualMode && manualReason.trim().length < 2) || !selectedClass || !selectedSubject || !sessionType || state !== "idle"} onClick={start}>{state === "starting" ? <LoaderCircle className="spin" size={19} /> : <Play size={19} />} Start attendance session</Button></div>
        </div>
      </section>}
      <div className="info-panel"><h3><MapPin size={15} /> Exact-class attendance</h3><p>Only approved students enrolled in the selected program, batch, semester, and class are added to this session.</p></div>
    </div>
  </ProductShell>;
}

// The classroom location, already being read: "Finding location…", then "Ready · ±12 m". Only asks (a tap) when
// location hasn't been allowed yet.
function LocationStatus({ live }: { live: ReturnType<typeof useLiveLocation> }) {
  const { reading, status } = live;
  if (reading) {
    const weak = reading.accuracyMetres > LOCATION_ACCURACY_LIMIT_METRES;
    return <span className={`live-location${weak ? " weak" : " ready"}`} role="status">{weak ? <LoaderCircle className="spin" size={16} aria-hidden /> : <CheckCircle2 size={16} aria-hidden />}{weak ? "Improving" : "Ready"} · ±{Math.round(reading.accuracyMetres)} m</span>;
  }
  if (status === "watching") return <span className="live-location" role="status"><LoaderCircle className="spin" size={16} aria-hidden /> Finding location…</span>;
  return <Button onClick={live.start}><Crosshair size={18} /> {status === "blocked" ? "Try again" : "Allow location"}</Button>;
}
