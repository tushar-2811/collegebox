"use client";

import {
  CheckCircle2,
  Clock3,
  Crosshair,
  KeyRound,
  LoaderCircle,
  MapPin,
  Navigation,
  ShieldAlert,
  Signal,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { attendanceBuffer, bufferText } from "@/lib/domain/attendance-buffer";
import { LOCATION_ACCURACY_LIMIT_METRES, PROXIMITY_THRESHOLD_METRES } from "@/lib/domain/attendance";
import type { VerificationReason } from "@/lib/domain/types";
import type { LocationReading } from "@/lib/location/capture";
import { ProductShell } from "@/components/product-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { KindChip } from "@/components/kind-chip";
import { StatusChip } from "@/components/ui/status-chip";
import { captureBestLocation } from "@/lib/location/capture";
import { useLiveLocation } from "@/lib/location/live";
import { LocationHelp, type LocationIssue } from "@/components/location-help";
import { NotificationOffer } from "@/components/notification-controls";
import { checkInFeedback } from "@/lib/feedback/check-in-feedback";
import { track } from "@/lib/analytics/track";

type Step =
  | "code"
  | "finding"
  | "consent"
  | "locating"
  | "success"
  | "review"
  | "recorded"
  | "waiting"
  // The class stopped taking attendance (often: a notification tapped after it closed).
  | "closed"
  | "error";
type Standing = { subject: string; sessionType: "LECTURE" | "LAB"; present: number; total: number; minimumPercent: number };
// How often to retry a check-in that couldn't reach the server, and how old a saved location may be when it's resent.
const RETRY_MS = 10_000;
const FRESH_LOCATION_MS = 90_000;
// A reading this precise is sent straight away. Otherwise the phone gets a few seconds to sharpen it, then (indoors,
// weak signal) a while longer with a "move near a window" nudge, sending as soon as it's precise enough to verify.
const GOOD_ENOUGH_METRES = 30;
const FIRST_WAIT_MS = 6000;
const WEAK_WAIT_MS = 14_000;
type SessionSummary = {
  id: string;
  program: string;
  batch: string;
  term: string;
  domain: string;
  className: string;
  classCode: string;
  subject: string | null;
  sessionType: "LECTURE" | "LAB";
  labGroupName: string | null;
  teacher: string;
  closesAt: string;
};

export function CheckInClient({
  shellUser,
  initialCode = "",
  initialSessionId = "",
}: {
  shellUser: { name: string; detail: string; initials: string };
  initialCode?: string;
  // From the "Class is live" card: check in to this session without typing the code.
  initialSessionId?: string;
}) {
  const [code, setCode] = useState(initialCode);
  const [step, setStep] = useState<Step>(initialSessionId ? "finding" : "code");
  const [standing, setStanding] = useState<Standing | null>(null);
  // A check-in that couldn't reach the server, kept to resend when the phone is back online.
  const waiting = useRef<{ location: LocationReading | null } | null>(null);
  const [session, setSession] = useState<SessionSummary | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locationIssue, setLocationIssue] = useState<LocationIssue | null>(null);
  const [locating, setLocating] = useState<"finding" | "weak" | "sending">("finding");
  const [outcome, setOutcome] = useState<{ reason: VerificationReason; distanceMetres: number | null } | null>(null);
  const live = useLiveLocation();
  const locationSignals = live.signals;

  // Without a code, the session from the "Class is live" card is used.
  const byCode = code.length === 6;

  const findSession = useCallback(async (query: string) => {
    setStep("finding");
    setError(null);
    try {
      const response = await fetch(`/api/v1/check-ins?${query}`);
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        code?: string;
        session?: SessionSummary;
      } | null;
      if (body?.code === "SESSION_CLOSED") {
        setError(body.error ?? "Attendance for this class has closed.");
        setStep("closed");
        return;
      }
      if (!response.ok || !body?.session) {
        setError(body?.error ?? "Session could not be found.");
        setStep("code");
        return;
      }
      setSession(body.session);
      setStep("consent");
    } catch {
      setError("Connection lost. Try finding the class again.");
      setStep("code");
    }
  }, []);

  function continueWithCode() {
    void findSession(new URLSearchParams({ code }).toString());
  }

  useEffect(() => {
    if (!initialSessionId) return;
    const start = window.setTimeout(() => void findSession(new URLSearchParams({ session: initialSessionId }).toString()), 0);
    return () => window.clearTimeout(start);
  }, [initialSessionId, findSession]);

  // Sends the check-in. Returns false only when the server couldn't be reached, so the caller can wait and retry.
  const send = useCallback(async (location: LocationReading | null, retrying: boolean) => {
    try {
      const response = await fetch("/api/v1/check-ins", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...(byCode ? { code } : { sessionId: session?.id ?? initialSessionId }), location, signals: location ? locationSignals() : null }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; code?: string; status?: string; reason?: VerificationReason; distanceMetres?: number | null; standing?: Standing | null } | null;
      if (!response.ok) {
        if (body?.code === "SESSION_CLOSED") {
          setError(body.error ?? "Attendance for this class has closed.");
          setStep("closed");
          return true;
        }
        // A retry can land after an earlier attempt already got through.
        if (retrying && response.status === 409) { setStep("recorded"); return true; }
        setError(body?.error ?? "Attendance could not be recorded.");
        setStep("error");
        return true;
      }
      setStanding(body?.standing ?? null);
      setOutcome(body?.reason ? { reason: body.reason, distanceMetres: body.distanceMetres ?? null } : null);
      const verified = body?.status === "PRESENT_VERIFIED";
      setStep(verified ? "success" : "review");
      checkInFeedback(verified ? "present" : "review");
      return true;
    } catch {
      return false;
    }
  }, [byCode, code, session, initialSessionId, locationSignals]);

  async function submitLocation(location: LocationReading | null) {
    setStep("locating");
    setLocating("sending");
    // A later failure here is about the server, not location, so drop the location help.
    if (location) setLocationIssue(null);
    if (!await send(location, false)) {
      waiting.current = { location };
      setStep("waiting");
    }
  }

  // While waiting for the network, resend when the phone reports it is back online and every few seconds. A saved
  // location older than 90 seconds is read again first (the server only accepts fresh readings). Retrying stops once
  // the class has closed.
  useEffect(() => {
    if (step !== "waiting") return;
    let busy = false;
    const retry = async () => {
      const pending = waiting.current;
      if (busy || !pending) return;
      if (session && Date.now() > new Date(session.closesAt).getTime() + 30_000) {
        waiting.current = null;
        setError("The class closed before your phone reconnected. Ask your teacher to mark you present.");
        track("check_in_failed", "offline_class_closed");
        setStep("error");
        return;
      }
      busy = true;
      let location = pending.location;
      if (location && Date.now() - Date.parse(location.capturedAt) > FRESH_LOCATION_MS) {
        location = await captureBestLocation({ maxWaitMs: 5000 }).catch(() => null);
        pending.location = location;
      }
      if (await send(location, true)) waiting.current = null;
      busy = false;
    };
    const timer = window.setInterval(() => void retry(), RETRY_MS);
    window.addEventListener("online", retry);
    return () => { window.clearInterval(timer); window.removeEventListener("online", retry); };
  }, [step, session, send]);

  async function shareLocation() {
    setStep("locating");
    setLocating("finding");
    setError(null);
    setLocationIssue(null);
    let reading: LocationReading | null;
    try {
      // Usually already there: the page has been reading location since it opened.
      reading = await live.waitFor(GOOD_ENOUGH_METRES, FIRST_WAIT_MS);
      if (!reading || reading.accuracyMetres > LOCATION_ACCURACY_LIMIT_METRES) {
        setLocating("weak");
        reading = (await live.waitFor(LOCATION_ACCURACY_LIMIT_METRES, WEAK_WAIT_MS)) ?? reading;
      }
    } catch (caught) {
      if (caught instanceof Error && caught.message === "UNSUPPORTED") { void submitLocation(null); return; }
      setLocationIssue("blocked");
      track("check_in_failed", "location_blocked");
      setError("Location is blocked for this site, so CollegeBox couldn't check you're in the room.");
      setStep("error");
      return;
    }
    if (!reading) {
      setLocationIssue("weak");
      track("check_in_failed", "location_weak");
      setError("Your phone couldn't get a location fix in 20 seconds. This happens deep inside buildings.");
      setStep("error");
      return;
    }
    setAccuracy(Math.round(reading.accuracyMetres));
    void submitLocation(reading);
  }

  return (
    <ProductShell
      role="student"
      context="Live check-in · one-time location"
      user={shellUser}
    >
      <div className="flow-shell">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Mark attendance</span>
            <h1>Check in to class.</h1>
            <p>Enter the current six-digit code shown by your teacher.</p>
          </div>
        </div>
        <section className="surface flow-card" aria-live="polite">
          {step === "code" ? (
            <>
              <div className="flow-icon">
                <KeyRound size={28} />
              </div>
              <h2>Enter session code</h2>
              <p>
                The code works only while attendance is open for your enrolled
                class.
              </p>
              <label className="field code-field">
                <span>Six-digit code</span>
                <input
                  className="input mono-type"
                  aria-label="Six-digit session code"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.replace(/\D/g, ""))
                  }
                />
              </label>
              <Button
                size="large"
                disabled={code.length !== 6}
                onClick={continueWithCode}
              >
                Find class
              </Button>
              {error ? (
                <p className="form-error" role="alert">
                  {error}
                </p>
              ) : null}
            </>
          ) : null}
          {step === "finding" ? (
            <div className="result-state">
              <div className="flow-icon">
                <LoaderCircle className="spin" size={32} />
              </div>
              <h2>Finding your class…</h2>
            </div>
          ) : null}
          {step === "consent" && session ? (
            <>
              <div className="session-mini-card">
                <span className="mono-type">{session.classCode}</span>
                <h3>{session.subject ?? session.className}</h3>
                <p className="session-subject">{session.subject ? `${session.className} ` : ""}<KindChip sessionType={session.sessionType} labGroupName={session.labGroupName} /></p>
                <p>
                  {[
                    session.program,
                    session.batch,
                    session.term,
                    session.domain,
                    session.teacher,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flow-icon">
                <MapPin size={28} />
              </div>
              <LiveLine reading={live.reading} watching={live.status === "watching"} />
              <h2>Share location once</h2>
              <p>
                We compare your position with the teacher&apos;s captured
                location. We do not track you in the background.
              </p>
              <div className="info-panel">
                <h3>What gets stored</h3>
                <p>
                  Verification result, distance, accuracy, and time. Precise
                  encrypted coordinates expire after 30 days.
                </p>
              </div>
              <Button size="large" onClick={() => void shareLocation()}>
                <Navigation size={18} /> Share location and check in
              </Button>
              <Button variant="secondary" onClick={() => void submitLocation(null)}><ShieldAlert size={18} /> Submit for teacher review</Button>
              <Button variant="ghost" onClick={() => setStep("code")}>
                {byCode ? "Use a different code" : "Enter a code instead"}
              </Button>
            </>
          ) : null}
          {step === "locating" ? <Locating phase={locating} accuracy={live.reading ? Math.round(live.reading.accuracyMetres) : null} /> : null}
          {step === "success" ? (
            <div className="result-state">
              <div className="flow-icon success-icon">
                <CheckCircle2 size={34} />
              </div>
              <StatusChip status="PRESENT_VERIFIED" />
              <h2>You&apos;re present.</h2>
              <p>
                Your live location
                {accuracy ? ` was accurate to ${accuracy} m and` : ""} has been
                verified.
              </p>
              <StandingLine standing={standing} />
              <NotificationOffer />
              <ButtonLink href="/student">Back to dashboard</ButtonLink>
            </div>
          ) : null}
          {step === "review" ? (
            <div className="result-state">
              <div className="flow-icon warning-icon">
                <ShieldAlert size={34} />
              </div>
              <StatusChip status="PRESENT_UNVERIFIED" />
              <h2>Check-in received.</h2>
              <p>{reviewReason(outcome, accuracy)} You have not been marked absent.</p>
              <StandingLine standing={standing} pending />
              <NotificationOffer />
              <ButtonLink href="/student">Back to dashboard</ButtonLink>
            </div>
          ) : null}
          {step === "recorded" ? (
            <div className="result-state">
              <div className="flow-icon success-icon">
                <CheckCircle2 size={34} />
              </div>
              <h2>Your attendance is recorded.</h2>
              <p>Your check-in reached the server while your connection was down. Your dashboard shows the result.</p>
              <ButtonLink href="/student">Back to dashboard</ButtonLink>
            </div>
          ) : null}
          {step === "waiting" ? (
            <div className="result-state">
              <div className="flow-icon warning-icon">
                <WifiOff size={32} />
              </div>
              <h2>Waiting for network…</h2>
              <p>Your check-in is saved on this phone and will be sent automatically as soon as you&apos;re back online. Keep this page open.</p>
              <LoaderCircle className="spin" size={22} aria-label="Retrying" />
            </div>
          ) : null}
          {step === "closed" ? (
            <div className="result-state">
              <div className="flow-icon warning-icon">
                <Clock3 size={32} />
              </div>
              <h2>Attendance has closed.</h2>
              <p>{error}</p>
              <p>If you were in class, ask your teacher to mark you present, or request it from History once the class shows there.</p>
              <ButtonLink href="/student/history">Open History</ButtonLink>
              <Button variant="ghost" onClick={() => { setError(null); setStep("code"); }}>Enter a code for another class</Button>
            </div>
          ) : null}
          {step === "error" ? (
            <div className="result-state">
              <div className="flow-icon warning-icon">
                <Crosshair size={34} />
              </div>
              <h2>Check-in not completed.</h2>
              <p>{error}</p>
              {locationIssue ? <LocationHelp issue={locationIssue} /> : null}
              <Button onClick={() => void shareLocation()}>Try location again</Button>
              <Button variant="secondary" onClick={() => void submitLocation(null)}><ShieldAlert size={18} /> Submit for teacher review</Button>
              <Button variant="ghost" onClick={() => setStep("code")}>
                Enter another code
              </Button>
            </div>
          ) : null}
        </section>
      </div>
    </ProductShell>
  );
}

// "Operating Systems · Lecture: now 86% · You can miss 3 more and stay at 75% or above". For a check-in in review, the
// figure assumes the teacher approves it.
function StandingLine({ standing, pending = false }: { standing: Standing | null; pending?: boolean }) {
  if (!standing || !standing.total) return null;
  const present = pending ? standing.present + 1 : standing.present;
  const percent = (100 * present) / standing.total;
  const buffer = attendanceBuffer(present, standing.total, standing.minimumPercent);
  const label = `${standing.subject} · ${standing.sessionType === "LAB" ? "Lab" : "Lecture"}`;
  return (
    <div className={`standing-line ${buffer?.kind === "above" && buffer.canMiss > 1 ? "ok" : buffer?.kind === "above" ? "warning" : "danger"}`}>
      <strong>{label}: {pending ? "once approved, " : "now "}{percent.toFixed(1)}%</strong>
      <span>{bufferText(buffer, standing.minimumPercent)}</span>
    </div>
  );
}

// Shown while finding the location: a ring that fills over the wait, and what the phone has so far. Indoors with a
// weak signal it says what helps and keeps trying by itself.
function Locating({ phase, accuracy }: { phase: "finding" | "weak" | "sending"; accuracy: number | null }) {
  const weak = phase === "weak";
  return (
    <div className="result-state">
      <div className={`locating-ring${weak ? " weak" : ""}${phase === "sending" ? " sending" : ""}`} aria-hidden>
        <svg className="locating-svg" viewBox="0 0 64 64"><circle className="track" cx="32" cy="32" r="28" /><circle key={phase} className="fill" cx="32" cy="32" r="28" style={{ animationDuration: `${weak ? WEAK_WAIT_MS : FIRST_WAIT_MS}ms` }} /></svg>
        {weak ? <Signal size={24} /> : <MapPin size={24} />}
      </div>
      <h2>{phase === "sending" ? "Checking you in…" : weak ? "Weak signal indoors" : "Getting your location…"}</h2>
      {phase === "sending" ? null : <p>{weak ? "Move near a window or doorway. Still trying automatically." : "Keep this page open."}</p>}
      {phase !== "sending" && accuracy !== null ? <span className="locating-accuracy">Accurate to ±{accuracy} m{accuracy > LOCATION_ACCURACY_LIMIT_METRES ? `, needs ±${LOCATION_ACCURACY_LIMIT_METRES} m` : ""}</span> : null}
    </div>
  );
}

// "Location ready · ±12 m" on the screen before the tap, so the student sees it's already done.
function LiveLine({ reading, watching }: { reading: LocationReading | null; watching: boolean }) {
  if (reading) return <span className="live-location ready"><CheckCircle2 size={15} aria-hidden /> Location ready · ±{Math.round(reading.accuracyMetres)} m</span>;
  if (watching) return <span className="live-location"><LoaderCircle className="spin" size={15} aria-hidden /> Finding your location…</span>;
  return null;
}

// Why a check-in went to the teacher, in the student's terms.
function reviewReason(outcome: { reason: VerificationReason; distanceMetres: number | null } | null, accuracy: number | null) {
  const distance = outcome?.distanceMetres == null ? null : Math.round(outcome.distanceMetres);
  switch (outcome?.reason) {
    case "OUTSIDE_THRESHOLD": return `You're about ${distance} m from your teacher; within ${PROXIMITY_THRESHOLD_METRES} m is confirmed automatically. Your teacher will review it.`;
    case "STUDENT_ACCURACY_LOW": return `Your phone's location was only accurate to ±${accuracy ?? "?"} m, too rough to confirm you're in the room. Your teacher will review it.`;
    case "TEACHER_ACCURACY_LOW": return "Your teacher's location was too rough to compare with yours, so they'll review it.";
    case "TEACHER_LOCATION_UNAVAILABLE": return "Your teacher didn't capture the classroom's location, so they'll review check-ins.";
    case "STUDENT_LOCATION_UNAVAILABLE": return "You checked in without location, so your teacher will review it.";
    case "SHARED_DEVICE": return "Someone else already checked in from this phone, so your teacher will review it.";
    case "LOCATION_SUSPICIOUS": return "Your phone's location couldn't be trusted (location-changing apps cause this), so your teacher will review it.";
    default: return "Your check-in needs teacher review.";
  }
}
