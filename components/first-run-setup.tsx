"use client";

import { Bell, CheckCircle2, LoaderCircle, MapPin, Smartphone } from "lucide-react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { InstallGuide } from "@/components/install-guide";
import { useNotificationStatus, useToggle } from "@/components/notification-controls";
import { useLocationPermission } from "@/components/phone-permissions";
import { Button } from "@/components/ui/button";
import { useInstallState } from "@/lib/install/install-state";
import { track } from "@/lib/analytics/track";
import { cn } from "@/lib/utils";

const DONE_KEY = "collegebox-setup-done";

function markDone() {
  try { window.localStorage.setItem(DONE_KEY, "1"); } catch { /* private mode: asked again next visit */ }
}

function done() {
  try { return window.localStorage.getItem(DONE_KEY) === "1"; } catch { return false; }
}

function Step({ icon, title, detail, state, children }: { icon: ReactNode; title: string; detail: ReactNode; state: "on" | "off" | "blocked"; children?: ReactNode }) {
  return (
    <li className={cn("setup-step", state)}>
      <span className="setup-step-icon" aria-hidden>{state === "on" ? <CheckCircle2 size={20} /> : icon}</span>
      <div className="setup-step-main">
        <strong>{title}</strong>
        <p>{detail}</p>
        {children}
      </div>
    </li>
  );
}

// The first time someone opens CollegeBox on a phone: ask for location (and, for students, notifications) up front,
// in one place, with what each is for, so check-in is a single tap later and nothing asks again in the middle of a
// class. Shown once per phone (the installed app counts as its own phone, which is when iPhones can allow
// notifications); "Skip for now" also ends it, and Settings → This phone has the same switches.
export function FirstRunSetup({ role }: { role: "student" | "teacher" }) {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [location, setLocation] = useLocationPermission();
  const [notifications, setNotifications] = useNotificationStatus();
  const { busy, turnOn } = useToggle(notifications, setNotifications);
  const install = useInstallState();
  const [asking, setAsking] = useState(false);
  const [guide, setGuide] = useState(false);
  const [phase, setPhase] = useState<"waiting" | "open" | "closed">("waiting");

  const student = role === "student";
  // Notifications are only offered where this phone can show them: a student, the app set up for them, and a phone
  // that supports them (iPhones only once CollegeBox is on the Home Screen).
  const device = notifications?.device;
  const notifyRelevant = student && Boolean(notifications?.publicKey) && device?.support !== "unsupported" && device?.support !== "update-ios";
  const notifyOn = Boolean(notifications?.on);
  const ready = location !== "checking" && (!student || notifications !== null);
  const allSet = location === "granted" && (!notifyRelevant || notifyOn);
  // Taking attendance (checking in, starting or running a session) asks for location itself; a setup screen there
  // would only get in the way mid-class.
  const skipHere = ["/student/check-in", "/teacher/start", "/teacher/session"].some((path) => pathname.startsWith(path));

  // Decided once, when the permissions are known: already set up here, everything already allowed, or ask.
  useEffect(() => {
    if (phase !== "waiting" || !ready || skipHere) return;
    queueMicrotask(() => {
      if (done()) setPhase("closed");
      else if (allSet) { markDone(); setPhase("closed"); }
      else setPhase("open");
    });
  }, [allSet, phase, ready, skipHere]);
  useEffect(() => {
    if (phase !== "open" || dialog.current?.open) return;
    dialog.current?.showModal();
    track("setup_shown");
  }, [phase]);

  function finish() {
    track(allSet ? "setup_done" : "setup_skipped");
    markDone();
    dialog.current?.close();
    setPhase("closed");
  }

  function allowLocation() {
    setAsking(true);
    navigator.geolocation.getCurrentPosition(
      () => { setAsking(false); setLocation("granted"); track("location_allowed"); },
      // Code 1 is a refusal; a timeout or weak signal indoors still means permission was given.
      (error) => { setAsking(false); setLocation(error.code === 1 ? "denied" : "granted"); track(error.code === 1 ? "location_denied" : "location_allowed"); },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
    );
  }

  if (phase !== "open") return null;
  const locationUse = student ? "Only at the moment you check in, to confirm you're in the classroom. Never in the background." : "Only when you start attendance, to mark where the classroom is. Never in the background.";
  const needsInstall = device?.support === "needs-install";
  return (
    <dialog ref={dialog} className="review-dialog setup-dialog" aria-labelledby="setup-title" onCancel={(event) => { event.preventDefault(); finish(); }}>
      <header className="setup-head">
        <Image src="/icon/192" alt="" width={44} height={44} loading="eager" unoptimized />
        <div>
          <h2 id="setup-title">Set up CollegeBox on this phone</h2>
          <p>{student ? "Two quick permissions, asked once, so marking attendance is one tap." : "One quick permission, asked once, so starting attendance is one tap."}</p>
        </div>
      </header>
      <ol className="setup-steps">
        <Step icon={<MapPin size={20} />} title="Location" state={location === "granted" ? "on" : location === "denied" ? "blocked" : "off"} detail={location === "denied" ? "Blocked. Allow location for CollegeBox in your phone's settings, or from Settings → This phone later." : locationUse}>
          {location === "granted" ? <span className="setup-ok">Allowed</span> : location !== "denied" ? <Button onClick={allowLocation} disabled={asking}>{asking ? <LoaderCircle className="spin" size={17} /> : <MapPin size={17} />} Allow location</Button> : null}
        </Step>
        {notifyRelevant ? (
          <Step icon={needsInstall ? <Smartphone size={20} /> : <Bell size={20} />} title="Notifications" state={notifyOn ? "on" : device?.permission === "denied" ? "blocked" : "off"} detail={notifyOn ? "You'll get one when a teacher opens attendance for your class." : needsInstall ? "On iPhone, notifications work once CollegeBox is on your Home Screen. Add it, open it from there, and you'll be asked here again." : device?.permission === "denied" ? "Blocked on this phone. You can turn them on later in Settings → This phone." : "Know the moment your teacher opens attendance, without keeping the app open. At most a few a day."}>
            {notifyOn ? <span className="setup-ok">On</span> : needsInstall && install ? <Button variant="secondary" onClick={() => setGuide(true)}><Smartphone size={17} /> Add to Home Screen</Button> : device?.permission !== "denied" ? <Button onClick={() => void turnOn()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Bell size={17} />} Turn on notifications</Button> : null}
          </Step>
        ) : null}
      </ol>
      <div className="setup-actions">
        {allSet ? <Button onClick={finish}>Done</Button> : <Button variant="ghost" onClick={finish}>Skip for now</Button>}
      </div>
      {guide && install ? <InstallGuide state={install} onClose={() => setGuide(false)} /> : null}
    </dialog>
  );
}
