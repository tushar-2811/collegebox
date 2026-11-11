"use client";

import { ArrowRight, Check, LoaderCircle } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useToast } from "@/components/toast";
import type { CreditPageCopy } from "@/lib/student-money/config";

// Joining the waitlist from the "first credit line" screen. The hero, the closing block and the sticky phone bar all
// share one state, so joining from any of them updates every one. There is deliberately no way to leave here.

type JoinState = { joined: boolean; busy: boolean; justJoined: boolean; join: () => Promise<void> };
const JoinContext = createContext<JoinState | null>(null);

function useJoin() {
  const state = useContext(JoinContext);
  if (!state) throw new Error("useJoin must be used inside CreditJoinProvider");
  return state;
}

export function CreditJoinProvider({ joined: initiallyJoined, children }: { joined: boolean; children: ReactNode }) {
  const [joined, setJoined] = useState(initiallyJoined);
  const [busy, setBusy] = useState(false);
  const [justJoined, setJustJoined] = useState(false);
  const { show } = useToast();

  const join = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/v1/credit-waitlist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "join" }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.joined) throw new Error(typeof body.error === "string" ? body.error : "That didn't work. Try again.");
      setJoined(true);
      setJustJoined(true);
    } catch (error) {
      show(error instanceof Error ? error.message : "That didn't work. Try again.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }, [show]);

  const value = useMemo(() => ({ joined, busy, justJoined, join }), [joined, busy, justJoined, join]);
  return <JoinContext.Provider value={value}>{children}</JoinContext.Provider>;
}

const SPARKS = Array.from({ length: 12 }, (_, index) => index);

export function JoinCta({ copy, align = "start" }: { copy: CreditPageCopy["join"]; align?: "start" | "center" }) {
  const { joined, busy, justJoined, join } = useJoin();
  if (joined) {
    return (
      <div className={`credit-joined align-${align}${justJoined ? " is-new" : ""}`} role="status">
        <span className="credit-joined-icon" aria-hidden>
          <Check size={22} strokeWidth={3} />
          {justJoined ? SPARKS.map((spark) => <i key={spark} style={{ "--a": `${spark * 30}deg` } as CSSProperties} />) : null}
        </span>
        <span className="credit-joined-text">
          <strong>{copy.joinedTitle}</strong>
          <span>{copy.joinedBody}</span>
        </span>
      </div>
    );
  }
  return (
    <div className={`credit-join align-${align}`} data-join-cta>
      <button type="button" className="credit-button" onClick={() => void join()} disabled={busy}>
        {busy ? <LoaderCircle className="spin" size={20} aria-hidden /> : null}
        {copy.label}
        <ArrowRight size={20} aria-hidden className="credit-button-arrow" />
      </button>
      <p className="credit-consent">{copy.consent}</p>
    </div>
  );
}

// Phones only: a bar pinned to the bottom while no other join button is on screen. After joining it confirms, then
// slides away.
export function StickyJoin({ copy }: { copy: CreditPageCopy["join"] }) {
  const { joined, busy, justJoined, join } = useJoin();
  const [ctaVisible, setCtaVisible] = useState(true);
  const [gone, setGone] = useState(joined && !justJoined);

  useEffect(() => {
    const targets = document.querySelectorAll("[data-join-cta]");
    if (!targets.length) return;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      setCtaVisible(visible.size > 0);
    });
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, [joined]);

  useEffect(() => {
    if (!joined) return;
    const timer = window.setTimeout(() => setGone(true), 2600);
    return () => window.clearTimeout(timer);
  }, [joined]);

  const hidden = gone || (!joined && ctaVisible);
  return (
    <div className={`credit-sticky${hidden ? " is-hidden" : ""}`} aria-hidden={hidden}>
      {joined ? (
        <div className="credit-sticky-joined"><Check size={18} strokeWidth={3} aria-hidden /> {copy.joinedTitle}</div>
      ) : (
        <button type="button" className="credit-button wide" onClick={() => void join()} disabled={busy} tabIndex={hidden ? -1 : 0}>
          {busy ? <LoaderCircle className="spin" size={20} aria-hidden /> : null}
          {copy.label}
          <ArrowRight size={20} aria-hidden className="credit-button-arrow" />
        </button>
      )}
    </div>
  );
}

// Fades sections in as they scroll into view. Anything already on screen when the page loads is shown straight away,
// so nothing flickers; without JavaScript everything is simply visible.
export function RevealOnScroll() {
  useEffect(() => {
    const root = document.querySelector(".credit-page");
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const items = [...root.querySelectorAll<HTMLElement>(".reveal")];
    for (const item of items) if (item.getBoundingClientRect().top < window.innerHeight) item.classList.add("is-in");
    root.classList.add("reveal-ready");
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -8% 0px" });
    items.filter((item) => !item.classList.contains("is-in")).forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);
  return null;
}
