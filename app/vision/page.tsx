import type { Metadata } from "next";
import { ArrowRight, Eye, Landmark, ShieldCheck, Sprout } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Our vision",
  description: "CollegeBox meets new-to-credit students in college, helps them get a first credit line on UPI through regulated bank partners, and stays with them for life, on the way to a digital lending bank for young people.",
};

const journey = [
  {
    stage: "College · today",
    title: "Earn trust every day.",
    body: "CollegeBox begins as the attendance app students, teachers and colleges use every class. It solves a real problem and becomes part of the student's day long before money is involved.",
    points: ["Live with our first pilot college", "Used every class, on the student's own phone", "Private by design, with every change audited"],
  },
  {
    stage: "College · next",
    title: "A first credit line on UPI.",
    body: "A small, pre-approved credit line from a regulated bank partner, usable through UPI at any shop or app that accepts UPI. One clear offer, accepted in a few taps, only if the student chooses it.",
    points: ["A small first limit, for example up to ₹5,000", "Clear terms shown up front, with no hidden charges", "Repaying on time builds the student's credit history"],
  },
  {
    stage: "First job",
    title: "Grow with the student.",
    body: "By graduation, a student who started with no credit history has a real one. Limits can grow with income, and the first salary meets a credit record instead of a blank page.",
    points: ["Higher limits as history and income grow", "Tools to understand and improve a credit score", "The same account from campus into working life"],
  },
  {
    stage: "For life",
    title: "A financial home for a generation.",
    body: "As life moves on, so do the needs: a first bike, a course, a deposit on a flat, insurance, savings. CollegeBox aims to be the trusted place where those journeys begin, always through regulated partners.",
    points: ["Credit, savings and insurance from licensed partners", "Offers chosen for the user, not for the highest fee", "Built on the trust earned in college"],
  },
  {
    stage: "The long run",
    title: "A digital bank for young people.",
    body: "Our end goal is to become India's first complete digital lending bank built for young people: credit, savings and payments designed around how they study, earn and spend. We will apply for the licence only once we have proven we can lend responsibly through partners.",
    points: ["Our own regulated lender, with RBI approval", "Credit and savings designed for first-time borrowers", "Everything on the phone, from first rupee to first home"],
  },
];

export default function VisionPage() {
  return (
    <main>
      <SiteHeader />

      <section className="vision-hero">
        <div className="marketing-container">
          <span className="eyebrow">Our vision</span>
          <h1 className="display-type">Your first credit line, from your first year of college.</h1>
          <p className="hero-support">
            Millions of students in India are new to credit: no history, so no credit, so no history. CollegeBox meets
            them in college, helps them get a fair first credit line on UPI through regulated bank partners, and stays
            with them for life, on the way to becoming a complete digital lending bank built for young people.
          </p>
        </div>
      </section>

      <section className="marketing-section tint">
        <div className="marketing-container vision-statement">
          <h2 className="display-type">The problem with being new to credit.</h2>
          <div className="vision-statement-copy">
            <p>
              A student without a credit history is invisible to lenders. Banks can&apos;t judge them, so they
              don&apos;t lend to them, so they never build the history that would let them borrow. Many first meet
              credit years later, often through expensive or informal loans.
            </p>
            <p>
              Yet students have real needs: books, travel home, exam fees, a phone that breaks in the middle of the
              semester. And they already pay for almost everything with UPI.
            </p>
            <p>
              Credit on UPI lets a bank give a small, pre-approved credit line that works anywhere UPI works. Used well, a
              small limit in college becomes a strong credit record by the first job. The hard part is reaching students
              early, earning their trust, and offering credit responsibly. That is what CollegeBox is built to do.
            </p>
          </div>
        </div>
      </section>

      <section className="marketing-section">
        <div className="marketing-container vision-statement">
          <h2 className="display-type">Why we start with attendance.</h2>
          <div className="vision-statement-copy">
            <p>
              Attendance happens every class, every day, for every student. A college rolls CollegeBox out to a whole
              cohort at once, and teachers, students and administrators all get something useful from day one.
            </p>
            <p>
              That daily habit is how a student comes to know and trust CollegeBox before we ever talk about money. We
              earn a place in their college life first, and only then offer to help with their financial one.
            </p>
          </div>
        </div>
      </section>

      <section className="marketing-section tint">
        <div className="marketing-container">
          <div className="section-heading">
            <h2 className="display-type">One relationship, for life.</h2>
            <p>We move to each stage only when the one before it works for real students.</p>
          </div>
          <ol className="vision-roadmap">
            {journey.map((step) => (
              <li key={step.stage}>
                <div>
                  <span className="mono-type">{step.stage}</span>
                  <h3>{step.title}</h3>
                </div>
                <div>
                  <p>{step.body}</p>
                  <ul>{step.points.map((point) => <li key={point}>{point}</li>)}</ul>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="marketing-section">
        <div className="marketing-container">
          <div className="section-heading">
            <h2 className="display-type">Credit, done responsibly.</h2>
            <p>Lending to young people is a responsibility. These promises come before growth.</p>
          </div>
          <div className="vision-principles">
            <article className="editorial-card indigo">
              <Landmark aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Regulated partners lend.</h3>
              <p>Credit lines come from RBI-regulated banks. The bank checks eligibility, completes KYC, sets the terms and makes every credit decision.</p>
            </article>
            <article className="editorial-card mint">
              <ShieldCheck aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Consent first, always optional.</h3>
              <p>Nothing is shared with a lender without the student&apos;s explicit permission. Attendance works the same whether or not a student ever applies.</p>
            </article>
            <article className="editorial-card sun">
              <Eye aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Small and clear.</h3>
              <p>Small first limits, the full cost shown before accepting, and reminders before a payment is due. No pressure and no surprises.</p>
            </article>
            <article className="editorial-card berry">
              <Sprout aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Built to help students grow.</h3>
              <p>Success means a student leaves college with a healthy credit record. Attendance and location data are not sold, and are not used for credit decisions without consent.</p>
            </article>
          </div>
          <p className="vision-note">
            CollegeBox does not offer credit today. Any future credit line will be provided by an RBI-regulated bank
            partner and will be subject to its eligibility checks and terms. CollegeBox is not a bank or a lender; becoming
            one would require a licence from the Reserve Bank of India.
          </p>
        </div>
      </section>

      <section className="marketing-section">
        <div className="marketing-container landing-cta">
          <div>
            <h2 className="display-type">It starts in the classroom.</h2>
            <p>We are working closely with our first colleges. Already invited? Sign in to get started.</p>
          </div>
          <div className="cta-actions">
            <ButtonLink href="/sign-in" size="large" variant="accent">
              Sign in with Google <ArrowRight aria-hidden="true" size={18} />
            </ButtonLink>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
