"use client";

import {
  CheckCircle2,
  Crosshair,
  KeyRound,
  LoaderCircle,
  MapPin,
  Navigation,
  ShieldAlert,
} from "lucide-react";
import { useState } from "react";
import { ProductShell } from "@/components/product-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { KindChip } from "@/components/kind-chip";
import { StatusChip } from "@/components/ui/status-chip";
import { captureBestLocation } from "@/lib/location/capture";
import { LocationHelp, type LocationIssue } from "./location-help";

type Step =
  | "code"
  | "finding"
  | "consent"
  | "locating"
  | "success"
  | "review"
  | "error";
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
}: {
  shellUser: { name: string; detail: string; initials: string };
  initialCode?: string;
}) {
  const [code, setCode] = useState(initialCode);
  const [step, setStep] = useState<Step>("code");
  const [session, setSession] = useState<SessionSummary | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [locationIssue, setLocationIssue] = useState<LocationIssue | null>(null);

  async function continueWithCode() {
    setStep("finding");
    setError(null);
    try {
      const response = await fetch(
        `/api/v1/check-ins?code=${encodeURIComponent(code)}`,
      );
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
  }

  async function submitLocation(
    location: {
      latitude: number;
      longitude: number;
      accuracyMetres: number;
      capturedAt: string;
    } | null,
  ) {
    setStep("locating");
    // A later failure here is about the server, not location, so drop the location help.
    if (location) setLocationIssue(null);
    try {
      const response = await fetch("/api/v1/check-ins", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, location }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        status?: string;
      } | null;
      if (!response.ok) {
        setError(body?.error ?? "Attendance could not be recorded.");
        setStep("error");
        return;
      }
      setStep(body?.status === "PRESENT_VERIFIED" ? "success" : "review");
    } catch {
      setError(
        "Connection lost. Attendance may have been saved; retry to check the result.",
      );
      setStep("error");
    }
  }

  async function shareLocation() {
    setStep("locating");
    setError(null);
    setLocationIssue(null);
    let reading;
    try {
      reading = await captureBestLocation();
    } catch (caught) {
      if (caught instanceof Error && caught.message === "UNSUPPORTED") {
        void submitLocation(null);
        return;
      }
      // GeolocationPositionError code 1 means permission was refused; anything else is a weak or missing reading.
      const blocked = typeof caught === "object" && caught !== null && "code" in caught && caught.code === 1;
      setLocationIssue(blocked ? "blocked" : "weak");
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
                Use a different code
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
              <ButtonLink href="/student">Back to dashboard</ButtonLink>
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
