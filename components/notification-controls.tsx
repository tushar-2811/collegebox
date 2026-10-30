"use client";

import { Bell, BellOff, LoaderCircle, Send, Share, SquarePlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { currentDevice, disableNotifications, enableNotifications, type DeviceState } from "@/lib/push/client";
import { snooze, snoozed } from "@/lib/install/install-state";

type Status = { device: DeviceState; publicKey: string | null; on: boolean };
const OFFER_DISMISSED = "collegebox-notification-offer-dismissed";

// This device and whether notifications are set up and on, read once in the browser.
function useNotificationStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/v1/devices", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { publicKey?: string | null; notifications?: boolean }) => { if (active) setStatus({ device: currentDevice(), publicKey: body.publicKey ?? null, on: Boolean(body.notifications) }); })
      .catch(() => { if (active) setStatus({ device: currentDevice(), publicKey: null, on: false }); });
    return () => { active = false; };
  }, []);
  return [status, setStatus] as const;
}

// Step-by-step help, written for the phone in the student's hand.
function InstallSteps() {
  return (
    <ol className="notify-steps">
      <li>In Safari, tap <Share size={15} aria-label="Share" /> <b>Share</b> at the bottom of the screen.</li>
      <li>Scroll down and tap <SquarePlus size={15} aria-hidden /> <b>Add to Home Screen</b>, then <b>Add</b>.</li>
      <li>Open CollegeBox from the new icon on your Home Screen and sign in.</li>
      <li>Go to <b>Settings</b> in CollegeBox and tap <b>Turn on notifications</b>.</li>
    </ol>
  );
}

function BlockedSteps({ device }: { device: DeviceState }) {
  if (device.platform === "ios") {
    return <ol className="notify-steps"><li>Open the iPhone <b>Settings</b> app and tap <b>Notifications</b>.</li><li>Tap <b>CollegeBox</b> and switch on <b>Allow Notifications</b>.</li><li>Come back here and tap <b>Turn on notifications</b>.</li></ol>;
  }
  if (device.platform === "android") {
    return device.installed
      ? <ol className="notify-steps"><li>Press and hold the CollegeBox icon, then tap <b>App info</b> (ⓘ).</li><li>Tap <b>Notifications</b> and switch them on.</li><li>Come back here and tap <b>Turn on notifications</b>.</li></ol>
      : <ol className="notify-steps"><li>Tap the icon to the left of the web address at the top of {device.browser === "samsung" ? "Samsung Internet" : "Chrome"}.</li><li>Tap <b>Permissions</b> (or <b>Site settings</b>), then <b>Notifications</b>, and choose <b>Allow</b>.</li><li>Come back here and tap <b>Turn on notifications</b>.</li></ol>;
  }
  return <ol className="notify-steps"><li>Click the icon to the left of the web address and set <b>Notifications</b> to <b>Allow</b>.</li><li>Come back here and tap <b>Turn on notifications</b>.</li></ol>;
}

function useToggle(status: Status | null, setStatus: (status: Status) => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function turnOn() {
    if (!status?.publicKey || busy) return;
    setBusy(true);
    const result = await enableNotifications(status.publicKey).catch(() => "failed" as const);
    setBusy(false);
    setStatus({ ...status, device: currentDevice(), on: result === "on" });
    if (result === "on") toast.show("Notifications are on. You'll hear when attendance opens.");
    else if (result === "failed") toast.show("Notifications couldn't be turned on. Try again.", { tone: "error" });
  }
  async function turnOff() {
    if (!status || busy) return;
    setBusy(true);
    await disableNotifications().catch(() => undefined);
    setBusy(false);
    setStatus({ ...status, device: currentDevice(), on: false });
    toast.show("Notifications are off for this phone.");
  }
  return { busy, turnOn, turnOff };
}

// Offered after a check-in: the moment a student sees why it helps. Shown once per phone until turned on or dismissed.
export function NotificationOffer() {
  const [status, setStatus] = useNotificationStatus();
  const { busy, turnOn } = useToggle(status, setStatus);
  const [dismissed, setDismissed] = useState(() => {
    try { return typeof window !== "undefined" && window.localStorage.getItem(OFFER_DISMISSED) === "1"; } catch { return false; }
  });
  if (!status?.publicKey || status.on || dismissed) return null;
  const { device } = status;
  const dismiss = () => { try { window.localStorage.setItem(OFFER_DISMISSED, "1"); } catch { /* private mode */ } setDismissed(true); };
  if (device.support === "ready" && device.permission === "default") {
    return (
      <div className="notify-offer">
        <Bell size={20} aria-hidden />
        <div><strong>Get a notification when attendance opens?</strong><p>You&apos;ll know the moment your teacher starts, without opening CollegeBox.</p></div>
        <div className="notify-offer-actions"><Button onClick={() => void turnOn()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Bell size={17} />} Turn on</Button><Button variant="ghost" onClick={dismiss}>Not now</Button></div>
      </div>
    );
  }
  if (device.support === "needs-install") {
    return (
      <div className="notify-offer">
        <Bell size={20} aria-hidden />
        <div><strong>Want a notification when attendance opens?</strong><p>On iPhone, notifications work once CollegeBox is on your Home Screen:</p><InstallSteps /></div>
        <div className="notify-offer-actions"><Button variant="ghost" onClick={dismiss}>Not now</Button></div>
      </div>
    );
  }
  return null;
}

const NUDGE_SNOOZED = "collegebox-notification-nudge-snoozed";

// A one-line version for the student home, shown only when one tap can turn notifications on (permission not asked
// yet). Blocked phones and iPhones that still need the Home Screen are handled in Settings and the install banner.
// "Not now" hides it for a week.
export function NotificationNudge() {
  const [status, setStatus] = useNotificationStatus();
  const { busy, turnOn } = useToggle(status, setStatus);
  const [hidden, setHidden] = useState(false);
  if (hidden || !status?.publicKey || status.on || status.device.support !== "ready" || status.device.permission !== "default" || snoozed(NUDGE_SNOOZED)) return null;
  return (
    <div className="notify-nudge" role="region" aria-label="Notifications">
      <span className="notify-nudge-icon" aria-hidden><Bell size={18} /></span>
      <p><strong>Know when class starts</strong><span>Get a notification when attendance opens.</span></p>
      <Button onClick={() => void turnOn()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : null} Turn on</Button>
      <button type="button" className="toast-close install-close" aria-label="Not now" onClick={() => { snooze(NUDGE_SNOOZED); setHidden(true); }}><X size={17} /></button>
    </div>
  );
}

// Settings → Notifications: the current state for this phone and exactly what to do next.
export function NotificationSettings({ heading }: { heading?: string }) {
  const toast = useToast();
  const [status, setStatus] = useNotificationStatus();
  const { busy, turnOn, turnOff } = useToggle(status, setStatus);
  const [testing, setTesting] = useState(false);
  if (!status) return <div className="notify-settings">{heading ? <div className="permission-head"><h3>{heading}</h3><span className="permission-status off">Checking…</span></div> : null}<p className="record-note"><LoaderCircle className="spin" size={16} /> Checking this phone…</p></div>;
  const { device } = status;
  const phone = device.platform === "ios" ? "iPhone" : device.platform === "android" ? "Android phone" : "device";

  async function sendTest() {
    setTesting(true);
    const response = await fetch("/api/v1/devices/test", { method: "POST" }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { error?: string } | null;
    setTesting(false);
    if (response?.ok) toast.show("Test sent. It should arrive in a few seconds.");
    else toast.show(body?.error ?? "The test could not be sent.", { tone: "error" });
  }

  let content;
  if (!status.publicKey) content = <p>Notifications aren&apos;t available yet. Your college will let you know when they are.</p>;
  else if (status.on) content = <><p className="notify-state on"><Bell size={17} aria-hidden /> On for this {phone}. You&apos;ll get one when a teacher opens attendance for your class.</p><div className="request-actions"><Button variant="secondary" onClick={() => void sendTest()} disabled={testing}>{testing ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />} Send a test</Button><Button variant="ghost" onClick={() => void turnOff()} disabled={busy}><BellOff size={17} /> Turn off</Button></div></>;
  else if (device.support === "update-ios") content = <p>Notifications need iOS 16.4 or newer. Update your iPhone in <b>Settings → General → Software Update</b>, then come back here.</p>;
  else if (device.support === "needs-install") content = <><p>On iPhone, notifications only work when CollegeBox is opened from your Home Screen.</p><InstallSteps /></>;
  else if (device.support === "unsupported") content = <p>This browser can&apos;t show notifications. {device.platform === "android" ? "Open CollegeBox in Chrome instead." : device.platform === "ios" ? "Add CollegeBox to your Home Screen from Safari." : "Try Chrome, Edge or Firefox."}</p>;
  else if (device.permission === "denied") content = <><p>Notifications are blocked for CollegeBox on this {phone}. To allow them:</p><BlockedSteps device={device} /><Button onClick={() => void turnOn()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Bell size={17} />} Turn on notifications</Button></>;
  else content = <><p>Get a notification on this {phone} when a teacher opens attendance for your class. You can turn it off any time.</p><Button onClick={() => void turnOn()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Bell size={17} />} Turn on notifications</Button></>;
  // Settings → This phone shows the heading with a one-word state, like its other rows.
  const [label, tone] = status.on ? ["On", "on"] : !status.publicKey || device.support === "unsupported" || device.support === "update-ios" ? ["Not available", "off"] : device.support === "needs-install" ? ["Needs the app", "off"] : device.permission === "denied" ? ["Blocked", "blocked"] : ["Off", "off"];
  return <div className="notify-settings">{heading ? <div className="permission-head"><h3>{heading}</h3><span className={`permission-status ${tone}`}>{label}</span></div> : null}{content}</div>;
}
