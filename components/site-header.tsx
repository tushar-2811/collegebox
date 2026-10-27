import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";

export function SiteHeader() {
  return (
    <>
      <div className="announcement">Digital attendance. No biometric device. Reports in one click.</div>
      <header className="site-header">
        <div className="site-header-inner">
          <Wordmark />
          <nav className="site-nav" aria-label="Main navigation">
            <Link href="/#how-it-works">How it works</Link>
            <Link href="/#for-everyone">For colleges</Link>
            <Link href="/#privacy">Privacy</Link>
            <Link href="/vision">Our vision</Link>
            <ButtonLink className="nav-cta" href="/sign-in" variant="primary">
              Sign in with Google <ArrowRight aria-hidden="true" size={16} />
            </ButtonLink>
          </nav>
        </div>
      </header>
    </>
  );
}
