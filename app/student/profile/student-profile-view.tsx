import type { ReactNode } from "react";
import { StudentIdCardView } from "@/components/student-id-card";
import type { StudentIdCard } from "@/lib/data/student-id";
import { ProfileCorrections, type MyCorrection } from "./corrections";

// The student's profile: their digital ID card on top, then their details as plain rows (not greyed-out form boxes),
// grouped by who they're about. Details come from the college; "Something wrong?" asks the admin to fix one.
export function StudentProfileView({ card, email, verifiable, corrections = [], extra }: { card: StudentIdCard | null; email: string; verifiable: boolean; corrections?: MyCorrection[]; extra?: ReactNode }) {
  const rows: { title: string; items: [string, string | null][] }[] = card ? [
    { title: "You", items: [["Full name", card.fullName], ["Google email", email], ["Roll number", card.rollNumber], ["Enrollment number", card.enrollmentNumber]] },
    { title: "College", items: [["College", card.college], ["Course", card.program], ["Domain", card.branch], ["Class", card.className], ["Semester", card.semester], ["Batch", card.batch]] },
  ] : [];
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Profile</span>
          <h1>Your student ID.</h1>
          <p>Show it at the library, the gate or the exam hall. The QR changes every minute, so only the real you can use it.</p>
        </div>
      </div>
      {card ? <StudentIdCardView card={card} verifiable={verifiable} /> : (
        <div className="info-panel warning"><h3>Your ID card isn&apos;t ready yet</h3><p>It appears once your college approves your student profile.</p></div>
      )}
      {rows.length ? (
        <div className="profile-sections">
          {rows.map((section) => (
            <section key={section.title} className="surface profile-section" aria-labelledby={`profile-${section.title}`}>
              <div className="surface-header"><h2 id={`profile-${section.title}`}>{section.title}</h2></div>
              <dl className="profile-rows">
                {section.items.filter(([, value]) => value).map(([label, value]) => (
                  <div key={label} className="profile-row"><dt>{label}</dt><dd>{value}</dd></div>
                ))}
              </dl>
            </section>
          ))}
          <ProfileCorrections
            current={card ? { fullName: card.fullName, rollNumber: card.rollNumber, enrollmentNumber: card.enrollmentNumber, class: card.className || null, course: [card.program, card.branch].filter(Boolean).join(" · ") || null, semester: card.semester || null } : {}}
            requests={corrections}
          />
        </div>
      ) : null}
      {extra}
    </>
  );
}
