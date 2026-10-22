import Image from "next/image";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock3,
  GraduationCap,
  MapPin,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { ButtonLink } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { redirectSignedInUser } from "@/lib/auth/redirect-signed-in";

export default async function LandingPage() {
  await redirectSignedInUser();
  return (
    <main>
      <SiteHeader />

      <section className="hero">
        <div className="marketing-container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">Made for real classrooms</span>
            <h1 className="display-type">
              Take attendance.{" "}
              <span className="underlined">Keep the class.</span>
            </h1>
            <p className="hero-support">
              Digital attendance on the phones you already have. No dedicated
              biometric device. Clear student records and one-click teacher reports.
            </p>
            <div className="hero-actions">
              <ButtonLink href="/sign-in" size="large">
                Sign in with Google <ArrowRight aria-hidden="true" size={18} />
              </ButtonLink>
              <ButtonLink href="#how-it-works" size="large" variant="accent">
                See how it works
              </ButtonLink>
            </div>
          </div>

          <Image
            className="hero-art"
            src="/images/collegebox-hero.png"
            width={1717}
            height={916}
            priority
            alt="A teacher and students using CollegeBox on their phones in a bright college classroom"
          />
        </div>

        <div className="marketing-container">
          <div className="proof-strip" aria-label="CollegeBox product promises">
            <div className="proof-item">
              <strong>2 minutes</strong>
              <span>Target time to finish attendance</span>
            </div>
            <div className="proof-item">
              <strong>30 metres</strong>
              <span>Location-assisted proximity check</span>
            </div>
            <div className="proof-item">
              <strong>1 click</strong>
              <span>CSV, Excel, and PDF reports</span>
            </div>
          </div>
        </div>
      </section>

      <section className="marketing-section" id="how-it-works">
        <div className="marketing-container">
          <div className="section-heading">
            <h2 className="display-type">
              Roll call, without calling the roll.
            </h2>
            <p>
              Three small actions turn a repetitive classroom task into a record
              everyone can trust.
            </p>
          </div>
          <div className="steps-grid">
            <article className="editorial-card berry">
              <span className="editorial-number">01</span>
              <h3>Teacher starts the session.</h3>
              <p>
                Pick the program, batch, active semester, and exact class.
                Today’s date and the five-minute window are ready.
              </p>
            </article>
            <article className="editorial-card indigo">
              <span className="editorial-number">02</span>
              <h3>Students check in.</h3>
              <p>
                Scan the session QR code, share location once, and get a clear
                result right away.
              </p>
            </article>
            <article className="editorial-card mint">
              <span className="editorial-number">03</span>
              <h3>Reports stay ready.</h3>
              <p>
                Class totals, teacher decisions, and exports remain
                organised automatically.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="marketing-section tint" id="for-everyone">
        <div className="marketing-container">
          <div className="section-heading">
            <h2 className="display-type">One box. Every side of attendance.</h2>
            <p>
              The personality stays friendly. The controls stay precise for each
              role.
            </p>
          </div>
          <div className="role-grid">
            <article className="editorial-card sun">
              <GraduationCap aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Students see the truth.</h3>
              <p>
                Own attendance, class percentages, and recorded results.
              </p>
            </article>
            <article className="editorial-card berry">
              <Smartphone aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Teachers keep teaching.</h3>
              <p>
                Start, watch, review, and close from a phone without losing ten
                minutes of class.
              </p>
            </article>
            <article className="editorial-card indigo">
              <BarChart3 aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Admins get clean records.</h3>
              <p>
                Manage people and academics, then download accurate reports
                without rebuilding spreadsheets.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="marketing-section" id="privacy">
        <div className="marketing-container">
          <div className="section-heading">
            <h2 className="display-type">
              Location for a moment. Attendance for the semester.
            </h2>
            <p>
              CollegeBox asks for location only during check-in and deletes
              precise coordinates after 30 days.
            </p>
          </div>
          <div className="steps-grid">
            <article className="editorial-card mint">
              <MapPin aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>One-time location.</h3>
              <p>
                No background tracking. No location in ordinary reports.
                Uncertain readings go to review.
              </p>
            </article>
            <article className="editorial-card sun">
              <ShieldCheck aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Private by role.</h3>
              <p>
                Students see themselves, teachers see their own sessions, and
                colleges remain isolated.
              </p>
            </article>
            <article className="editorial-card berry">
              <CheckCircle2 aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Every change audited.</h3>
              <p>
                Manual marks, reviews, and corrections keep the actor, time, old
                value, and reason.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="marketing-section">
        <div className="marketing-container landing-cta">
          <div>
            <span className="eyebrow" style={{ color: "#ffd767" }}>
              <Clock3 aria-hidden="true" size={16} /> Ready when the class is
            </span>
            <h2 className="display-type">Give the hour back to teaching.</h2>
            <p>
              Sign in with Google, complete your college profile once, and keep
              every attendance record in one place.
            </p>
          </div>
          <div className="cta-actions">
            <ButtonLink href="/sign-in" size="large" variant="accent">
              Open CollegeBox <Users aria-hidden="true" size={18} />
            </ButtonLink>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="marketing-container site-footer-inner">
          <Wordmark />
          <span>Private, transparent attendance for real classrooms.</span>
          <span>© 2026 CollegeBox</span>
        </div>
      </footer>
    </main>
  );
}
