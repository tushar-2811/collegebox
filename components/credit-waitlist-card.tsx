"use client";

import { Check, CheckCircle2, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/toast";
import type { CreditWaitlistConfig } from "@/lib/student-money/config";

// The opt-in card for the first credit line. Every word comes from config; the server decides whether it's shown.
export function CreditWaitlistCard({ copy, joined: initiallyJoined }: { copy: CreditWaitlistConfig["copy"]; joined: boolean }) {
  const [joined, setJoined] = useState(initiallyJoined);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function update(action: "join" | "leave") {
    setBusy(true);
    try {
      const response = await fetch("/api/v1/credit-waitlist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "That didn't work. Try again.");
      setJoined(Boolean(body.joined));
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "That didn't work. Try again.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`waitlist-card${joined ? " is-joined" : ""}`} aria-labelledby="waitlist-title">
      <div className="waitlist-main">
        <div className="waitlist-top">
          <span className="waitlist-mark" aria-hidden>₹</span>
          {copy.badge ? <span className="waitlist-badge">{copy.badge}</span> : null}
        </div>
        {joined ? (
          <div className="waitlist-joined" role="status">
            <h2 id="waitlist-title"><CheckCircle2 size={22} aria-hidden /> {copy.joinedTitle}</h2>
            <p>{copy.joinedBody}</p>
            <button type="button" className="waitlist-leave" onClick={() => void update("leave")} disabled={busy}>{copy.leaveLabel}</button>
          </div>
        ) : (
          <>
            <h2 id="waitlist-title">{copy.title}</h2>
            <p className="waitlist-body">{copy.body}</p>
            {copy.points.length ? (
              <ul className="waitlist-points">
                {copy.points.map((point) => <li key={point}><span aria-hidden><Check size={14} strokeWidth={3} /></span>{point}</li>)}
              </ul>
            ) : null}
            <div className="waitlist-action">
              <Button type="button" className="waitlist-join" onClick={() => void update("join")} disabled={busy}>
                {busy ? <LoaderCircle className="spin" size={18} aria-hidden /> : null}{copy.joinLabel}
              </Button>
              <p className="waitlist-consent">{copy.consent}</p>
            </div>
          </>
        )}
      </div>
      <div className="waitlist-art" aria-hidden>
        <div className="waitlist-upi-card">
          <span className="chip" />
          <span className="upi">UPI</span>
          <span className="line" />
          <span className="line short" />
        </div>
      </div>
    </section>
  );
}
