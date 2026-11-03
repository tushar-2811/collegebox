"use client";

import { ArrowDown, ArrowUp, Copy, Ellipsis, Share, SquarePlus, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, type ReactNode } from "react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import type { InstallState } from "@/lib/install/install-state";

type Step = { icon: ReactNode; title: ReactNode; detail?: ReactNode };

function steps({ way, ipad }: InstallState): Step[] {
  const finish: Step[] = [
    { icon: <SquarePlus size={20} />, title: <>Tap <b>Add to Home Screen</b></>, detail: "Scroll down the list if you don't see it straight away." },
    { icon: <span className="install-step-add">Add</span>, title: <>Tap <b>Add</b> at the top right</>, detail: "Keep Open as Web App switched on if your iPhone shows it." },
    { icon: <Image src="/icon/192" alt="" width={22} height={22} loading="eager" unoptimized />, title: <>Open <b>CollegeBox</b> from your Home Screen</>, detail: "Sign in once more there. From then on it opens like an app, with notifications." },
  ];
  if (way === "ios-chrome") return [{ icon: <Share size={20} />, title: <>Tap <b>Share</b> in the address bar</>, detail: "It's at the top right, next to the web address." }, ...finish];
  return [{ icon: <Share size={20} />, title: <>Tap <b>Share</b></>, detail: ipad ? "It's at the top right of Safari." : <>It&apos;s in the bar at the bottom. Don&apos;t see it? Tap <Ellipsis size={14} aria-label="More" /> first.</> }, ...finish];
}

// Full-screen help for adding CollegeBox to an iPhone or iPad Home Screen: each step with the icon to look for, and an
// arrow towards where Share sits in this browser. Browsers that can't add to the Home Screen get a link to copy.
export function InstallGuide({ state, onClose }: { state: InstallState; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  useEffect(() => { dialog.current?.showModal(); }, []);
  const pointDown = state.way === "ios-safari" && !state.ipad;
  const pointUp = state.way === "ios-chrome" || (state.way === "ios-safari" && state.ipad);
  return (
    <dialog ref={dialog} className="install-guide" aria-labelledby="install-guide-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
      {pointUp ? <span className="install-pointer up" aria-hidden><ArrowUp size={22} /></span> : null}
      <div className="install-guide-body">
        <header>
          <Image src="/icon/192" alt="" width={48} height={48} className="install-guide-icon" loading="eager" unoptimized />
          <div>
            <h2 id="install-guide-title">Add CollegeBox to your Home Screen</h2>
            <p>Takes 10 seconds. Opens full screen, and lets you get a notification when attendance opens.</p>
          </div>
          <Button size="icon" variant="ghost" aria-label="Close" title="Close" onClick={onClose}><X size={18} /></Button>
        </header>
        {state.way === "ios-other" ? (
          <div className="install-guide-other">
            <p>This browser can&apos;t add apps to the Home Screen. Open CollegeBox in <b>Safari</b> instead:</p>
            <Button onClick={() => { void navigator.clipboard.writeText(window.location.origin).then(() => toast.show("Link copied. Paste it into Safari."), () => toast.show(`Open ${window.location.host} in Safari.`)); }}><Copy size={17} /> Copy link for Safari</Button>
          </div>
        ) : (
          <ol className="install-guide-steps">
            {steps(state).map((step, index) => (
              <li key={index}>
                <span className="install-step-number">{index + 1}</span>
                <span className="install-step-icon" aria-hidden>{step.icon}</span>
                <span className="install-step-text"><strong>{step.title}</strong>{step.detail ? <span>{step.detail}</span> : null}</span>
              </li>
            ))}
          </ol>
        )}
        <Button variant="secondary" onClick={onClose}>Got it</Button>
      </div>
      {pointDown ? <span className="install-pointer down" aria-hidden><span>Share is down here</span><ArrowDown size={22} /></span> : null}
    </dialog>
  );
}
