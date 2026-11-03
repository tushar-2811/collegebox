"use client";

import { Bell, LoaderCircle, MapPin, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { offersInstall } from "@/components/install-prompt";
import { useNotificationStatus, useToggle } from "@/components/notification-controls";
import { useLocationPermission } from "@/components/phone-permissions";
import { Button } from "@/components/ui/button";
import { useInstallState } from "@/lib/install/install-state";
import { track } from "@/lib/analytics/track";

// The browser and the installed app keep separate "done" marks: Android shares storage between them, and the app
// still has class alerts to ask about after the browser has finished with location.
const DONE_KEY = "collegebox-setup-done";
const APP_DONE_KEY = "collegebox-setup-done-app";
// Android hands over its install event a moment after the page loads; wait that long before deciding the app can't
// be installed here, so the permission banner doesn't flash up just before the install one.
const INSTALL_GRACE_MS = 3000;

function markDone(key: string) {
  try { window.localStorage.setItem(key, "1"); } catch { /* private mode: asked again next visit */ }
}

function done(key: string) {
  try { return window.localStorage.getItem(key) === "1"; } catch { return false; }
}

// Asks for location (and, for students in the installed app, notifications) up front, one small banner at a time, so check-in is a single
// tap later and nothing asks in the middle of a class. Installing comes first: while the install banner is up this
// waits, so in a phone's browser it appears only once the app is installed and opened, or the person chose "Not now",
// or the phone can't install it. Shown once per phone (the installed app counts as its own phone on iPhones); the ✕
// ends it, and Settings → This phone has the same switches.
export function FirstRunSetup({ role }: { role: "student" | "teacher" }) {
  const pathname = usePathname();
  const [location, setLocation] = useLocationPermission();
  const [notifications, setNotifications] = useNotificationStatus();
  const { busy, turnOn } = useToggle(notifications, setNotifications);
  const install = useInstallState();
  const [asking, setAsking] = useState(false);
  const [phase, setPhase] = useState<"waiting" | "open" | "closed">("waiting");

  const student = role === "student";
  const device = notifications?.device;
  const inApp = install?.way === "installed";
  const doneKey = inApp ? APP_DONE_KEY : DONE_KEY;
  // Class alerts are only offered inside the installed app, where they work on every phone; the browser asks for
  // location alone.
  const notifyRelevant = student && inApp && Boolean(notifications?.publicKey) && device?.support !== "unsupported" && device?.support !== "update-ios" && device?.support !== "needs-install";
  const notifyOn = Boolean(notifications?.on);
  const needLocation = location !== "granted" && location !== "denied" && location !== "checking";
  const needNotify = notifyRelevant && !notifyOn && device?.permission !== "denied";
  const step = needLocation ? "location" : needNotify ? "notifications" : null;
  const allSet = location === "granted" && (!notifyRelevant || notifyOn);
  const ready = location !== "checking" && (!student || notifications !== null) && install !== null;
  const installFirst = install !== null && offersInstall(install);
  // Taking attendance (checking in, starting or running a session) asks for location itself; a banner there would only
  // get in the way mid-class.
  const skipHere = ["/student/check-in", "/teacher/start", "/teacher/session"].some((path) => pathname.startsWith(path));

  // Decided once, when the permissions are known and installing isn't being suggested: already set up here,
  // nothing left to ask, or ask.
  useEffect(() => {
    if (phase !== "waiting" || !ready || skipHere || installFirst) return;
    const decide = () => {
      if (done(doneKey)) setPhase("closed");
      else if (!step) { markDone(doneKey); setPhase("closed"); }
      else { setPhase("open"); track("setup_shown"); }
    };
    const timer = window.setTimeout(decide, install?.way === "manual" ? INSTALL_GRACE_MS : 0);
    return () => window.clearTimeout(timer);
  }, [doneKey, installFirst, install?.way, phase, ready, skipHere, step]);

  // Each answer moves to the next question; once nothing is left the banner goes.
  useEffect(() => {
    if (phase !== "open" || step) return;
    queueMicrotask(() => {
      track(allSet ? "setup_done" : "setup_skipped");
      markDone(doneKey);
      setPhase("closed");
    });
  }, [allSet, doneKey, phase, step]);

  function close() {
    track("setup_skipped");
    markDone(doneKey);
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

  if (phase !== "open" || !step || skipHere) return null;
  const askLocation = step === "location";
  return (
    <aside className="phone-banner" aria-label="Set up CollegeBox">
      <span className="phone-banner-icon" aria-hidden>{askLocation ? <MapPin size={20} /> : <Bell size={20} />}</span>
      <div className="phone-banner-text">
        <strong>{askLocation ? "Allow location" : "Turn on class alerts"}</strong>
        <p>{askLocation ? (student ? "Confirms you're in class when you check in. Never used in the background." : "Marks where your class is when you start attendance. Never in the background.") : "Know the moment your teacher opens attendance."}</p>
      </div>
      {askLocation
        ? <Button onClick={allowLocation} disabled={asking}>{asking ? <LoaderCircle className="spin" size={17} /> : <MapPin size={17} />} Allow location</Button>
        : <Button onClick={() => void turnOn()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Bell size={17} />} Turn on</Button>}
      <button type="button" className="phone-banner-close" aria-label="Not now" onClick={close}><X size={18} /></button>
    </aside>
  );
}
