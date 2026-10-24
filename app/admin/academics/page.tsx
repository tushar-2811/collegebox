import { BookOpen, Inbox } from "lucide-react";
import { ObjectId } from "mongodb";
import { ProductShell } from "@/components/product-shell";
import { requireRole } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { getUserContext, shellUser } from "@/lib/data/live";
import { BatchAdvance } from "./batch-advance";
import { ButtonLink } from "@/components/ui/button";

export default async function AdminAcademicsPage() {
  const user = await requireRole("admin");
  const context = await getUserContext(user);
  const database = await getDatabase();
  const institutionId = user.activeInstitutionId
    ? new ObjectId(user.activeInstitutionId)
    : null;
  const data = collections(database);
  const [programs, subjects, batches, terms] = institutionId
    ? await Promise.all([
        data.programs.find({ institutionId }).sort({ name: 1 }).toArray(),
        data.subjects.find({ institutionId, status: "ACTIVE" }).toArray(),
        data.batches.find({ institutionId, status: "ACTIVE" }).sort({ startYear: -1 }).toArray(),
        data.academicTerms.find({ institutionId, status: "ACTIVE" }).toArray(),
      ])
    : [[], [], [], []];
  const subjectCounts = new Map<string, number>();
  for (const subject of subjects)
    subjectCounts.set(
      subject.programId.toString(),
      (subjectCounts.get(subject.programId.toString()) ?? 0) + 1,
    );
  return (
    <ProductShell
      role="admin"
      context="Academic structure"
      user={shellUser(user, context.detail)}
    >
      <div className="page-heading">
        <div>
          <span className="eyebrow">Academics</span>
          <h1>Programs to classrooms.</h1>
          <p>
            This structure controls enrollment and exact-class attendance
            eligibility.
          </p>
        </div>
        <ButtonLink href="/admin/setup" variant="secondary">College setup</ButtonLink>
        <ButtonLink href="/admin/academics/lab-groups" variant="secondary">Lab groups</ButtonLink>
      </div>
      {programs.length === 0 ? (
        <section className="surface empty-state">
          <div>
            <span className="empty-state-icon">
              <Inbox size={26} />
            </span>
            <h3>No academic programs</h3>
            <p>
              Programs created through onboarding or admin setup will appear
              here.
            </p>
          </div>
        </section>
      ) : (
        <div className="academic-grid">
          {programs.map((program) => (
            <article
              className="surface academic-card"
              key={program._id.toString()}
            >
              <span className="academic-icon">
                <BookOpen size={25} />
              </span>
              <h2>{String(program.name)}</h2>
              <p>
                {program.durationYears} years · {program.domains.length} domains
              </p>
              <div>
                <strong>
                  {program.domains.reduce(
                    (total, domain) => total + domain.classes.length,
                    0,
                  )}{" "}
                  classes · {subjectCounts.get(program._id.toString()) ?? 0}{" "}
                  subjects
                </strong>
              </div>
            </article>
          ))}
        </div>
      )}
      <section className="surface"><div className="surface-header"><h2>Batch semesters</h2></div><div className="surface-body">{batches.map((batch) => {
        const current = terms.find((term) => term._id.equals(batch.activeTermId));
        const next = current ? terms.find((term) => term.programId.equals(batch.programId) && term.sequenceNumber === current.sequenceNumber + 1) : null;
        return <BatchAdvance key={batch._id.toString()} id={batch._id.toString()} label={`${programs.find((program) => program._id.equals(batch.programId))?.name ?? "Program"} / ${batch.label}`} current={current?.name ?? "Semester unavailable"} next={next ? { id: next._id.toString(), name: next.name } : null} />;
      })}</div></section>
    </ProductShell>
  );
}
