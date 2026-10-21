import { ArrowRight } from "lucide-react";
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
            <a href="#how-it-works">How it works</a>
            <a href="#for-everyone">For colleges</a>
            <a href="#privacy">Privacy</a>
            <ButtonLink className="nav-cta" href="/sign-in" variant="primary">
              Sign in with Google <ArrowRight aria-hidden="true" size={16} />
            </ButtonLink>
          </nav>
        </div>
      </header>
    </>
  );
}
