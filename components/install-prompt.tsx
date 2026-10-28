"use client";

import { Download, Share, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const DISMISSED_KEY = "collegebox-install-dismissed";

function remembered() {
  try { return window.localStorage.getItem(DISMISSED_KEY) === "1"; } catch { return false; }
}
function remember() {
  try { window.localStorage.setItem(DISMISSED_KEY, "1"); } catch { /* private mode: just hide for now */ }
}

// Suggests adding CollegeBox to the phone's home screen, once, until dismissed. Android browsers offer a native Install
// button; iPhones need the Share → Add to Home Screen steps. Hidden when already running as an installed app.
export function InstallPrompt() {
  const [mode, setMode] = useState<"android" | "ios" | null>(null);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);

  useEffect(() => {
    if (remembered() || window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone)) return;
    const onPrompt = (event: Event) => { event.preventDefault(); setInstallEvent(event as InstallEvent); setMode("android"); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const agent = navigator.userAgent;
    const iphone = /iPhone|iPod/.test(agent) || (/iPad|Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
    // iPhone Safari can't prompt, so explain the steps instead (other iPhone browsers can't add to the home screen).
    const timer = iphone && /Safari/.test(agent) && !/CriOS|FxiOS|EdgiOS/.test(agent) ? window.setTimeout(() => setMode("ios"), 1500) : undefined;
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.clearTimeout(timer); };
  }, []);

  if (!mode) return null;
  const close = () => { remember(); setMode(null); };
  return (
    <aside className="install-prompt" aria-label="Install CollegeBox">
      <div>
        <strong>Add CollegeBox to your home screen</strong>
        <p>{mode === "ios" ? <>Tap <Share size={14} aria-label="Share" /> Share, then <b>Add to Home Screen</b>, to open it like an app.</> : "Open attendance in one tap, full screen, like an app."}</p>
      </div>
      {mode === "android" && installEvent ? <Button onClick={() => { void installEvent.prompt(); void installEvent.userChoice.finally(close); }}><Download size={17} /> Install</Button> : null}
      <button type="button" className="toast-close install-close" aria-label="Not now" onClick={close}><X size={18} /></button>
    </aside>
  );
}
