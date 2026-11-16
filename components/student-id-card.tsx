"use client";

import { BadgeCheck, LoaderCircle, Maximize2, QrCode, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { StudentIdCard } from "@/lib/data/student-id";

const REFRESH_MS = 60_000;

type Token = { token: string; expiresAt: number; fetchedAt: number };

// The digital student ID card. Its QR holds a signed token that the card swaps for a fresh one every minute (and when
// the app comes back to the foreground), so a screenshot stops working within minutes. The ring round the QR shows
// the minute running down. "Show to verify" opens a large QR that's easy to scan.
export function StudentIdCardView({ card, verifiable }: { card: StudentIdCard; verifiable: boolean }) {
  const [token, setToken] = useState<Token | null>(null);
  const [failed, setFailed] = useState(false);
  const [origin, setOrigin] = useState("");
  const [now, setNow] = useState(0);
  const [showing, setShowing] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/student-id/token", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const body = await response.json() as { token: string; expiresAt: number };
      setToken({ ...body, fetchedAt: Date.now() });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!verifiable) return;
    const start = window.setTimeout(() => { setOrigin(window.location.origin); void refresh(); }, 0);
    const timer = window.setInterval(() => void refresh(), REFRESH_MS);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(start); window.clearInterval(timer); window.clearInterval(clock); document.removeEventListener("visibilitychange", onVisible); };
  }, [verifiable, refresh]);

  const url = token && origin ? `${origin}/verify/${encodeURIComponent(token.token)}` : null;
  const elapsed = token && now ? Math.min(1, Math.max(0, (now - token.fetchedAt) / REFRESH_MS)) : 0;
  const initials = card.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
  const course = [card.program, card.branch].filter(Boolean).join(" · ");

  return (
    <section className="sid" aria-label="Your student ID card">
      <div className="sid-card">
        <span className="sid-sun" aria-hidden />
        <span className="sid-sheen" aria-hidden />
        <div className="sid-top">
          <span className="sid-brand">CollegeBox<i>.</i></span>
          <span className="sid-label">Student ID</span>
        </div>
        <div className="sid-main">
          {card.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a Google profile photo; no image optimisation needed
            <img className="sid-photo" src={card.photoUrl} alt="" referrerPolicy="no-referrer" />
          ) : <span className="sid-photo initials" aria-hidden>{initials}</span>}
          <div className="sid-who">
            <span className="sid-college">{card.college}</span>
            <strong>{card.fullName}</strong>
            {course ? <span className="sid-course">{course}</span> : null}
          </div>
        </div>
        <dl className="sid-facts">
          <div><dt>Roll number</dt><dd>{card.rollNumber || "—"}</dd></div>
          {card.enrollmentNumber ? <div><dt>Enrollment</dt><dd>{card.enrollmentNumber}</dd></div> : null}
          {card.className ? <div><dt>Class</dt><dd>{card.className}</dd></div> : null}
          {card.semester ? <div><dt>Semester</dt><dd>{card.semester}</dd></div> : null}
        </dl>
        <div className="sid-bottom">
          <span className="sid-verified"><BadgeCheck size={15} aria-hidden /> Verified by {card.college || "your college"}</span>
          {card.batch ? <span className="sid-batch">Batch {card.batch}</span> : null}
        </div>
        <div className="sid-qr">
          <QrBox url={url} failed={failed} verifiable={verifiable} elapsed={elapsed} size={112} />
          <span className="sid-live">{verifiable ? <><i aria-hidden />Live · changes every minute</> : "QR not available yet"}</span>
        </div>
      </div>
      {verifiable ? (
        <div className="sid-actions">
          <button type="button" className="button button-primary" onClick={() => setShowing(true)} disabled={!url}><Maximize2 size={17} aria-hidden /> Show to verify</button>
          <p>A guard, librarian or invigilator scans it with their phone camera. Screenshots stop working after a few minutes.</p>
        </div>
      ) : null}
      {showing && url ? <VerifyDialog card={card} url={url} elapsed={elapsed} initials={initials} onClose={() => setShowing(false)} /> : null}
    </section>
  );
}

function QrBox({ url, failed, verifiable, elapsed, size }: { url: string | null; failed: boolean; verifiable: boolean; elapsed: number; size: number }) {
  return (
    <span className={`sid-qr-box${url ? " is-live" : ""}`} style={{ "--elapsed": elapsed } as CSSProperties}>
      {url ? (
        <QRCodeSVG value={url} size={size} bgColor="#ffffff" fgColor="#162033" level="M" aria-label="Student ID verification QR code" />
      ) : (
        <span className="sid-qr-empty">{!verifiable ? <QrCode size={34} aria-hidden /> : failed ? "Retrying…" : <LoaderCircle className="spin" size={24} aria-hidden />}</span>
      )}
    </span>
  );
}

function VerifyDialog({ card, url, elapsed, initials, onClose }: { card: StudentIdCard; url: string; elapsed: number; initials: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} className="sid-dialog" aria-labelledby="sid-dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <button type="button" className="sid-dialog-close" onClick={onClose} aria-label="Close"><X size={20} /></button>
      <div className="sid-dialog-person">
        {card.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a Google profile photo; no image optimisation needed
          <img className="sid-photo small" src={card.photoUrl} alt="" referrerPolicy="no-referrer" />
        ) : <span className="sid-photo small initials" aria-hidden>{initials}</span>}
        <div><strong id="sid-dialog-title">{card.fullName}</strong><span>{card.rollNumber}</span></div>
      </div>
      <span className="sid-qr-box is-live big" style={{ "--elapsed": elapsed } as CSSProperties}>
        <QRCodeSVG value={url} size={240} bgColor="#ffffff" fgColor="#162033" level="M" aria-label="Student ID verification QR code" />
      </span>
      <p>Ask them to scan this with their phone camera. It changes every minute.</p>
    </dialog>
  );
}
