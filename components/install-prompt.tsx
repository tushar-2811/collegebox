"use client";

import { Download, Smartphone, X } from "lucide-react";
import { useState } from "react";
import { InstallGuide } from "@/components/install-guide";
import { Button } from "@/components/ui/button";
import { promptInstall, snooze, snoozed, useInstallState } from "@/lib/install/install-state";

const SNOOZE_KEY = "collegebox-install-snoozed";

// Suggests adding CollegeBox to the phone's home screen. Android browsers get the native Install button; iPhones get a
// "Show me how" guide with each Share → Add to Home Screen step. "Not now" hides it for a week; Settings always has it.
// Hidden when already running as an installed app, and on laptops.
export function InstallPrompt() {
  const state = useInstallState();
  const [hidden, setHidden] = useState(false);
  const [guide, setGuide] = useState(false);
  const ios = state?.way === "ios-safari" || state?.way === "ios-chrome" || state?.way === "ios-other";
  if (!state || hidden || (!ios && state.way !== "prompt") || snoozed(SNOOZE_KEY)) return guide && state ? <InstallGuide state={state} onClose={() => setGuide(false)} /> : null;
  const close = () => { snooze(SNOOZE_KEY); setHidden(true); };
  return (
    <>
      <aside className="install-prompt" aria-label="Install CollegeBox">
        <span className="install-prompt-icon" aria-hidden><Smartphone size={20} /></span>
        <div className="install-prompt-text">
          <strong>Get the CollegeBox app</strong>
          <p>{ios ? "Add it to your Home Screen to check in faster and get notified when class starts." : "Open attendance in one tap, full screen, with notifications."}</p>
        </div>
        {ios ? <Button onClick={() => setGuide(true)}>Show me how</Button> : <Button onClick={() => void promptInstall().then((done) => { if (done) setHidden(true); })}><Download size={17} /> Install</Button>}
        <button type="button" className="toast-close install-close" aria-label="Not now" onClick={close}><X size={18} /></button>
      </aside>
      {guide ? <InstallGuide state={state} onClose={() => { setGuide(false); close(); }} /> : null}
    </>
  );
}
