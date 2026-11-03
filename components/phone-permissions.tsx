"use client";

import { Bell, CheckCircle2, Download, LoaderCircle, MapPin, Smartphone } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { InstallGuide } from "@/components/install-guide";
import { LocationHelp } from "@/components/location-help";
import { NotificationSettings } from "@/components/notification-controls";
import { Button } from "@/components/ui/button";
import { promptInstall, useInstallState } from "@/lib/install/install-state";
import { cn } from "@/lib/utils";
import { track } from "@/lib/analytics/track";

export type LocationState = "granted" | "prompt" | "denied" | "unknown" | "checking";

// Location permission as the browser reports it, kept current if the person changes it in their phone's settings.
// Older iPhones have no permissions API; there we only know once a reading is asked for.
export function useLocationPermission() {
  const [state, setState] = useState<LocationState>("checking");
  useEffect(() => {
    let status: PermissionStatus | null = null;
    const update = () => setState(status ? (status.state as LocationState) : "unknown");
    if (!navigator.permissions?.query) { queueMicrotask(() => setState("unknown")); return; }
    navigator.permissions.query({ name: "geolocation" }).then((result) => { status = result; update(); result.addEventListener("change", update); }, () => setState("unknown"));
    return () => status?.removeEventListener("change", update);
  }, []);
  return [state, setState] as const;
}

function Row({ icon, title, status, tone = "off", children }: { icon: ReactNode; title: string; status?: string; tone?: "on" | "off" | "blocked"; children?: ReactNode }) {
  return (
    <div className="permission-row">
      <span className="permission-icon" aria-hidden>{icon}</span>
      <div className="permission-main">
        <div className="permission-head"><h3>{title}</h3>{status ? <span className={cn("permission-status", tone)}>{status}</span> : null}</div>
        {children}
      </div>
    </div>
  );
}

function AppRow() {
  const state = useInstallState();
  const [guide, setGuide] = useState(false);
  if (!state) return <Row icon={<Smartphone size={18} />} title="App on this phone" status="Checking…" tone="off" />;
  const ios = state.way === "ios-safari" || state.way === "ios-chrome" || state.way === "ios-other";
  if (state.way === "installed") return <Row icon={<Smartphone size={18} />} title="App on this phone" status="Installed" tone="on"><p>You&apos;re using the CollegeBox app.</p></Row>;
  return (
    <Row icon={<Smartphone size={18} />} title="App on this phone" status="Not installed" tone="off">
      <p>{ios ? "Add CollegeBox to your Home Screen: it opens full screen and can send notifications." : state.way === "prompt" ? "Install CollegeBox: it opens in one tap, full screen, like an app." : "On your phone, open CollegeBox in Chrome (Android) or Safari (iPhone) to install it."}</p>
      {ios ? <Button variant="secondary" onClick={() => setGuide(true)}>Show me how</Button> : state.way === "prompt" ? <Button variant="secondary" onClick={() => void promptInstall()}><Download size={17} /> Install app</Button> : null}
      {guide ? <InstallGuide state={state} onClose={() => setGuide(false)} /> : null}
    </Row>
  );
}

function LocationRow({ role }: { role: "student" | "teacher" | "admin" }) {
  const [state, setState] = useLocationPermission();
  const [asking, setAsking] = useState(false);
  const use = role === "student" ? "only at the moment you check in" : "only when you capture the classroom location";
  function ask() {
    setAsking(true);
    navigator.geolocation.getCurrentPosition(
      () => { setAsking(false); setState("granted"); track("location_allowed"); },
      // Code 1 is a refusal; a timeout or weak signal still means permission was given.
      (error) => { setAsking(false); setState(error.code === 1 ? "denied" : "granted"); track(error.code === 1 ? "location_denied" : "location_allowed"); },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
    );
  }
  const button = <Button variant="secondary" onClick={ask} disabled={asking}>{asking ? <LoaderCircle className="spin" size={17} /> : <MapPin size={17} />} {state === "denied" ? "Try location again" : state === "unknown" ? "Check location" : "Allow location"}</Button>;
  if (state === "checking") return <Row icon={<MapPin size={18} />} title="Location" status="Checking…" tone="off" />;
  if (state === "granted") return <Row icon={<MapPin size={18} />} title="Location" status="Allowed" tone="on"><p>CollegeBox reads your location {use}, never in the background.</p></Row>;
  if (state === "denied") return <Row icon={<MapPin size={18} />} title="Location" status="Blocked" tone="blocked"><p>Attendance needs your location {use}. To allow it:</p><LocationHelp issue="blocked" />{button}</Row>;
  return <Row icon={<MapPin size={18} />} title="Location" status={state === "unknown" ? "Asked when needed" : "Not allowed yet"} tone="off"><p>Attendance needs your location {use}. Allow it now so check-in is one tap later.</p>{button}</Row>;
}

// Settings → This phone: every permission CollegeBox uses, whether it's on, and the one step to change it.
export function PhonePermissions({ role }: { role: "student" | "teacher" | "admin" }) {
  return (
    <div className="permission-list">
      <AppRow />
      <LocationRow role={role} />
      {role === "student" ? <div className="permission-row"><span className="permission-icon" aria-hidden><Bell size={18} /></span><div className="permission-main"><NotificationSettings heading="Notifications" /></div></div> : null}
      <p className="record-note permission-footnote"><CheckCircle2 size={15} aria-hidden /> CollegeBox never reads your contacts, photos or messages.</p>
    </div>
  );
}
