"use client";

import {
  CheckCircle2,
  Crosshair,
  KeyRound,
  LoaderCircle,
  MapPin,
  Navigation,
  ShieldAlert,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { attendanceBuffer, bufferText } from "@/lib/domain/attendance-buffer";
import type { LocationReading } from "@/lib/location/capture";
import { ProductShell } from "@/components/product-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { KindChip } from "@/components/kind-chip";
import { StatusChip } from "@/components/ui/status-chip";
import { captureBestLocation } from "@/lib/location/capture";
import { takeWarmLocation, warmUpLocation } from "@/lib/location/warm-up";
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
  | "error";
type Standing = { subject: string; sessionType: "LECTURE" | "LAB"; present: number; total: number; minimumPercent: number };
// How often to retry a check-in that couldn't reach the server, and how old a saved location may be when it's resent.
const RETRY_MS = 10_000;
const FRESH_LOCATION_MS = 90_000;
// A warmed-up reading this precise is sent without waiting for a new one.
const WARM_GOOD_ENOUGH_METRES = 30;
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

  // Without a code, the session from the "Class is live" card is used.
  const byCode = code.length === 6;

  const findSession = useCallback(async (query: string) => {
    setStep("finding");
    setError(null);
    try {
      const response = await fetch(`/api/v1/check-ins?${query}`);
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        session?: SessionSummary;
      } | null;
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

  // Start reading location as the page opens (only if already allowed), so it's ready by the time they tap.
  useEffect(() => { void warmUpLocation(); }, []);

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
        body: JSON.stringify({ ...(byCode ? { code } : { sessionId: session?.id ?? initialSessionId }), location }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; status?: string; standing?: Standing | null } | null;
      if (!response.ok) {
        // A retry can land after an earlier attempt already got through.
        if (retrying && response.status === 409) { setStep("recorded"); return true; }
        setError(body?.error ?? "Attendance could not be recorded.");
        setStep("error");
        return true;
      }
      setStanding(body?.standing ?? null);
      const verified = body?.status === "PRESENT_VERIFIED";
      setStep(verified ? "success" : "review");
      checkInFeedback(verified ? "present" : "review");
      return true;
    } catch {
      return false;
    }
  }, [byCode, code, session, initialSessionId]);

  async function submitLocation(location: LocationReading | null) {
    setStep("locating");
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
    setError(null);
    setLocationIssue(null);
    // A precise reading taken moments ago (while the class card or this page was open) is used straight away.
    const warm = await takeWarmLocation();
    if (warm && warm.accuracyMetres <= WARM_GOOD_ENOUGH_METRES) {
      setAccuracy(Math.round(warm.accuracyMetres));
      void submitLocation(warm);
      return;
    }
    let reading;
    try {
      reading = await captureBestLocation();
      if (warm && warm.accuracyMetres < reading.accuracyMetres) reading = warm;
    } catch (caught) {
      if (warm) { setAccuracy(Math.round(warm.accuracyMetres)); void submitLocation(warm); return; }
      if (caught instanceof Error && caught.message === "UNSUPPORTED") {
        void submitLocation(null);
        return;
      }
      // GeolocationPositionError code 1 means permission was refused; anything else is a weak or missing reading.
      const blocked = typeof caught === "object" && caught !== null && "code" in caught && caught.code === 1;
      setLocationIssue(blocked ? "blocked" : "weak");
      track("check_in_failed", blocked ? "location_blocked" : "location_weak");
      setError(blocked
        ? "Location is blocked for this site, so CollegeBox couldn't check you're in the room."
        : "Your phone couldn't find a location reading in time.");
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
          {step === "locating" ? (
            <div className="result-state">
              <div className="flow-icon">
                <LoaderCircle className="spin" size={32} />
              </div>
              <h2>Checking your position…</h2>
              <p>Getting the most accurate reading. This can take up to 8 seconds; keep this page open.</p>
            </div>
          ) : null}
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
              <p>
                Your reading needs teacher review. You have not been
                automatically marked absent.
              </p>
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
