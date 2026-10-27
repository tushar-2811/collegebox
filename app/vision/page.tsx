import type { Metadata } from "next";
import { ArrowRight, HeartHandshake, ShieldCheck, Smartphone, Users } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Our vision",
  description: "Why CollegeBox exists, what we believe, and where we are going: from attendance colleges can trust to a lasting companion for students.",
};

const roadmap = [
  {
    stage: "Now",
    title: "Attendance colleges can rely on.",
    body: "One college, one cohort at a time. A teacher starts a session in seconds, students check in from their own phones, and every record is ready for reports.",
    points: ["Invite-only onboarding from the college's own Excel rosters", "Lectures, labs and lab groups counted fairly", "Regularization that teachers can review in a few taps"],
  },
  {
    stage: "Next",
    title: "Proof of presence that stays simple.",
    body: "Make check-in harder to fake without making it harder to use.",
    points: ["Saved room locations instead of the teacher's phone", "Rotating classroom codes that expire in seconds", "Timetables that fill in the class, room and lab group for you"],
  },
  {
    stage: "Later",
    title: "One place for a student's college life.",
    body: "Attendance is the daily habit. From there, CollegeBox can carry more of what students and colleges need through the semester, earning each step with the same care for privacy.",
    points: ["A clear academic record students can take with them", "Useful services for students as they move into work", "Always optional, always with explicit consent"],
  },
];

export default function VisionPage() {
  return (
    <main>
      <SiteHeader />

      <section className="vision-hero">
        <div className="marketing-container">
          <span className="eyebrow">Our vision</span>
          <h1 className="display-type">Give every class hour back to learning.</h1>
          <p className="hero-support">
            CollegeBox starts with the smallest daily task in a college, taking attendance, and does it so well
            that teachers, students and administrators trust it. That trust is what everything else is built on.
          </p>
        </div>
      </section>

      <section className="marketing-section tint">
        <div className="marketing-container vision-statement">
          <h2 className="display-type">Why we started with roll call.</h2>
          <div className="vision-statement-copy">
            <p>
              In many colleges a teacher still spends ten to fifteen minutes of every class calling names. Then the same
              names are typed into spreadsheets, reconciled at the end of the semester, and argued over when a student
              falls short.
            </p>
            <p>
              Students rarely see where they stand until it is too late. Administrators inherit records that nobody can
              fully trust. Biometric machines cost money, break, and queue students at the door.
            </p>
            <p>
              Every student already carries a phone. CollegeBox turns that phone into a quick, private check-in, and
              turns the result into records that stay correct from the first class to the final report.
            </p>
          </div>
        </div>
      </section>

      <section className="marketing-section">
        <div className="marketing-container">
          <div className="section-heading">
            <h2 className="display-type">What we believe.</h2>
            <p>Four principles decide what we build, and what we refuse to build.</p>
          </div>
          <div className="vision-principles">
            <article className="editorial-card indigo">
              <Smartphone aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Phones, not hardware.</h3>
              <p>No devices to buy, install or repair. If students carry phones, a college can start this week.</p>
            </article>
            <article className="editorial-card mint">
              <ShieldCheck aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Privacy by default.</h3>
              <p>Location is asked for once, at check-in, and precise coordinates are deleted after 30 days. Each person sees only what their role needs.</p>
            </article>
            <article className="editorial-card sun">
              <HeartHandshake aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Fair before clever.</h3>
              <p>An uncertain reading goes to a teacher for review, never straight to absent. Every change keeps who made it, when, and why.</p>
            </article>
            <article className="editorial-card berry">
              <Users aria-hidden="true" size={34} strokeWidth={1.8} />
              <h3>Every side wins.</h3>
              <p>Teachers get their time back, students see their own record, and administrators get reports without rebuilding spreadsheets.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="marketing-section tint">
        <div className="marketing-container">
          <div className="section-heading">
            <h2 className="display-type">Where we are going.</h2>
            <p>We grow one dependable step at a time, and only move on when the last step works for real classrooms.</p>
          </div>
          <ol className="vision-roadmap">
            {roadmap.map((step) => (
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
            <h2 className="display-type">How we will know it works.</h2>
            <p>The goals we have set for our first college pilot.</p>
          </div>
          <div className="vision-measures">
            <div><strong>30 sec</strong><span>for a teacher to start a session</span></div>
            <div><strong>2 min</strong><span>to finish attendance for a full class</span></div>
            <div><strong>90%</strong><span>of the pilot cohort onboarded</span></div>
            <div><strong>70%</strong><span>of pilot classes using it every week</span></div>
          </div>
          <p className="vision-note">These are targets for the pilot, not results yet. We will publish what we learn.</p>
        </div>
      </section>

      <section className="marketing-section">
        <div className="marketing-container landing-cta">
          <div>
            <h2 className="display-type">Bring CollegeBox to your college.</h2>
            <p>We are starting with a small number of colleges and working closely with each one. Already invited? Sign in to get started.</p>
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
