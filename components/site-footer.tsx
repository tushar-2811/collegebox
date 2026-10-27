import Link from "next/link";
import { Wordmark } from "@/components/wordmark";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="marketing-container site-footer-inner">
        <Wordmark />
        <nav className="footer-links" aria-label="Footer">
          <Link href="/vision">Our vision</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
        <span>© 2026 CollegeBox</span>
      </div>
    </footer>
  );
}
