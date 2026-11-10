import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import type { CreditWaitlistConfig } from "@/lib/student-money/config";

// The slim "first credit line" banner on the student home and Profile. The whole banner is a link to the screen that
// explains it; joining happens there. Every word comes from config.
export function CreditBanner({ copy, joined }: { copy: CreditWaitlistConfig["banner"]; joined: boolean }) {
  return (
    <Link href="/student/credit" className={`credit-banner${joined ? " is-joined" : ""}`}>
      <span className="credit-banner-art" aria-hidden>
        <span className="credit-mini-card">
          <i className="chip" />
          <b>UPI</b>
          <span className="sheen" />
        </span>
      </span>
      <span className="credit-banner-text">
        {joined ? <span className="credit-banner-badge joined"><Check size={12} strokeWidth={3} aria-hidden /> {copy.joinedLabel}</span> : copy.badge ? <span className="credit-banner-badge">{copy.badge}</span> : null}
        <strong>{copy.title}</strong>
        <span className="credit-banner-body">{copy.body}</span>
      </span>
      <span className="credit-banner-cta">
        <span className="label">{copy.cta}</span>
        <ArrowRight size={18} aria-hidden />
      </span>
    </Link>
  );
}
