import Link from "next/link";
import { ArrowLeft, Nfc, Sparkles } from "lucide-react";

// Shown while /student/credit loads (for example right after tapping the banner), instead of the student dashboard's
// skeleton. Same top bar as the page, then the card with its sunrise rising inside it, a turning sunrise ring and a
// sliding progress bar. Still with reduced motion.
export default function CreditLoading() {
  return (
    <main className="credit-loader">
      <header className="credit-topbar">
        <Link href="/student" className="credit-back" aria-label="Back to CollegeBox"><ArrowLeft size={20} /></Link>
        <span className="credit-brand">CollegeBox<span className="dot">.</span> <span className="credit-brand-tag">Credit</span></span>
        <span className="credit-topbar-tag"><Sparkles size={13} aria-hidden /><span>AI-native</span></span>
      </header>
      <div className="credit-loader-body" role="status" aria-live="polite">
        <div className="credit-loader-stage" aria-hidden>
          <span className="credit-loader-glow" />
          <span className="credit-loader-ring" />
          <div className="credit-loader-card">
            <span className="credit-loader-sun" />
            <span className="credit-loader-sheen" />
            <span className="credit-loader-row"><b>CollegeBox<i>.</i></b><em>UPI</em></span>
            <span className="credit-loader-row start"><span className="credit-loader-chip" /><Nfc size={18} /></span>
            <span className="credit-loader-lines"><span /><span /></span>
          </div>
        </div>
        <p className="credit-loader-text">Getting your first credit line ready<span className="credit-loader-dots" aria-hidden><i>.</i><i>.</i><i>.</i></span></p>
        <span className="credit-loader-bar" aria-hidden><span /></span>
      </div>
    </main>
  );
}
