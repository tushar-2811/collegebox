import { BadgeCheck, Clock3, ShieldAlert, UserX } from "lucide-react";
import type { StudentIdCard, StudentIdVerification } from "@/lib/data/student-id";

const timeText = (ms: number) => new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(ms);

// The result of scanning a student ID QR: verified (with the printed-ID details), expired, inactive or not valid.
export function VerifyView({ result, checkedAt }: { result: StudentIdVerification; checkedAt: number }) {
  return (
    <main className="verify-page">
      <div className="verify-shell">
        <span className="verify-brand">CollegeBox<span>.</span> <em>Student ID check</em></span>
        {result.status === "valid" ? (
          <section className="verify-card valid" aria-labelledby="verify-title">
            <div className="verify-status"><BadgeCheck size={22} aria-hidden /><h1 id="verify-title">Verified student</h1></div>
            <Person card={result.card} />
            <p className="verify-foot">Checked at {timeText(checkedAt)} · Compare the photo with the person in front of you.</p>
          </section>
        ) : result.status === "expired" ? (
          <section className="verify-card expired">
            <div className="verify-status"><Clock3 size={22} aria-hidden /><h1>This QR has expired</h1></div>
            <p>The ID card QR changes every minute, so screenshots stop working. Ask the student to open their ID card in CollegeBox and show it again.</p>
            <p className="verify-foot">Shown at {timeText(result.issuedAt)}, checked at {timeText(checkedAt)}.</p>
          </section>
        ) : result.status === "inactive" ? (
          <section className="verify-card invalid">
            <div className="verify-status"><UserX size={22} aria-hidden /><h1>Not an active student</h1></div>
            <p>This ID belongs to someone who is no longer an active student here. Please check another ID.</p>
          </section>
        ) : (
          <section className="verify-card invalid">
            <div className="verify-status"><ShieldAlert size={22} aria-hidden /><h1>{result.status === "unavailable" ? "ID checks aren't available" : "Not a valid CollegeBox ID"}</h1></div>
            <p>{result.status === "unavailable" ? "ID verification isn't set up yet. Please check the student's printed college ID." : "This QR wasn't issued by CollegeBox, or it was changed. Please check another ID."}</p>
          </section>
        )}
      </div>
    </main>
  );
}

function Person({ card }: { card: StudentIdCard }) {
  const initials = card.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
  return (
    <div className="verify-person">
      {card.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a Google profile photo; no image optimisation needed
        <img className="verify-photo" src={card.photoUrl} alt={`Photo of ${card.fullName}`} referrerPolicy="no-referrer" />
      ) : <span className="verify-photo initials" aria-hidden>{initials}</span>}
      <div className="verify-details">
        <strong>{card.fullName}</strong>
        <dl>
          <div><dt>Roll number</dt><dd>{card.rollNumber || "—"}</dd></div>
          <div><dt>College</dt><dd>{card.college}</dd></div>
          <div><dt>Course</dt><dd>{[card.program, card.branch].filter(Boolean).join(" · ") || "—"}</dd></div>
          {card.batch ? <div><dt>Batch</dt><dd>{card.batch}</dd></div> : null}
        </dl>
      </div>
    </div>
  );
}
