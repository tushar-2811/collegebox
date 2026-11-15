import Link from "next/link";
import { ArrowLeft, Hand, ScanFace } from "lucide-react";
import { bundledStudentMoneyConfig } from "@/lib/student-money/load";

// Shown while the Magic Pay page loads: the same top bar, then a scan frame that recognises a face, then a palm,
// with a sweeping scan line, a turning sunrise ring and a sliding bar. Still with reduced motion.
export default function MagicPayLoading() {
  const magic = bundledStudentMoneyConfig.creditWaitlist.magic;
  return (
    <main className="credit-loader magic-loader">
      <header className="credit-topbar">
        <Link href="/student/credit" className="credit-back" aria-label="Back to your first credit line"><ArrowLeft size={20} /></Link>
        <span className="credit-brand">CollegeBox<span className="dot">.</span> <span className="credit-brand-tag">{magic.brandTag}</span></span>
        <span className="credit-topbar-tag"><ScanFace size={13} aria-hidden /><span>Face &amp; palm</span></span>
      </header>
      <div className="credit-loader-body" role="status" aria-live="polite">
        <div className="magic-loader-stage" aria-hidden>
          <span className="credit-loader-glow" />
          <span className="credit-loader-ring" />
          <div className="magic-loader-frame">
            <i /><i /><i /><i />
            <span className="magic-loader-icon face"><ScanFace size={58} strokeWidth={1.3} /></span>
            <span className="magic-loader-icon palm"><Hand size={54} strokeWidth={1.3} /></span>
            <span className="magic-loader-scan" />
          </div>
        </div>
        <p className="credit-loader-text">{magic.loader}<span className="credit-loader-dots" aria-hidden><i>.</i><i>.</i><i>.</i></span></p>
        <span className="credit-loader-bar" aria-hidden><span /></span>
      </div>
    </main>
  );
}
