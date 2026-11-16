import { Inbox } from "lucide-react";
import { ObjectId } from "mongodb";
import { ProductShell } from "@/components/product-shell";
import { requireRole } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections, type StudentPlacement } from "@/lib/db/models";
import { getTeacherClassOptions, getUserContext, shellUser } from "@/lib/data/live";
import { StaffInvitePanel } from "./staff-invite-panel";
import { MemberDirectory, type MemberRow } from "./member-directory";
import { NotJoinedPanel, type NotJoinedClass } from "./not-joined-panel";
import { StudentPhones } from "./student-phones";
import { studentPhoneSummary } from "@/lib/data/device-summary";
import { emailConfigured } from "@/lib/email/outbox";
import { StudentInvitePanel } from "./student-invite-panel";
import { TeacherInvitePanel } from "./teacher-invite-panel";
import { CorrectionRequests } from "./correction-requests";
import { listPendingCorrections } from "@/lib/data/profile-corrections";

export default async function AdminPeoplePage() {
  const user = await requireRole("admin");
  const context = await getUserContext(user);
  const database = await getDatabase();
  const data = collections(database);
  const institutionId = new ObjectId(user.activeInstitutionId!);
  const classOptions = await getTeacherClassOptions(user);
  const [memberships, inviteDocuments, openStudentInvites, phones, corrections] = await Promise.all([
    data.memberships.find({ institutionId }).sort({ createdAt: -1 }).toArray(),
    data.staffInvites
      .aggregate<{
        _id: ObjectId;
        normalizedEmail: string | null;
        role: "student" | "teacher" | "admin";
        acceptedByUserId?: ObjectId;
        status: "ACTIVE" | "ACCEPTED" | "REVOKED";
        isExpired: boolean;
        expiresAt: Date;
        createdAt: Date;
      }>([
        { $match: { institutionId } },
        { $sort: { createdAt: -1 } },
        { $limit: 500 },
        {
          $addFields: {
            isExpired: {
              $and: [
                { $eq: ["$status", "ACTIVE"] },
                { $lte: ["$expiresAt", "$$NOW"] },
              ],
            },
          },
        },
      ])
      .toArray(),
    // Every open student invitation, for "Not joined yet".
    data.staffInvites.aggregate<{ _id: ObjectId; studentPlacement: StudentPlacement; expired: boolean }>([
      { $match: { institutionId, role: "student", status: "ACTIVE", studentPlacement: { $exists: true } } },
      { $project: { studentPlacement: 1, expired: { $lte: ["$expiresAt", "$$NOW"] } } },
    ]).toArray(),
    studentPhoneSummary(data, institutionId),
    listPendingCorrections(institutionId),
  ]);
  const userIds = memberships.map((membership) => membership.userId);
  const people = userIds.length
    ? await data.users
        .find(
          { _id: { $in: userIds } },
          { projection: { displayName: 1, email: 1 } },
        )
        .toArray()
    : [];
  const peopleMap = new Map(
    people.map((person) => [person._id.toString(), person]),
  );
  const membershipMap = new Map(memberships.map((membership) => [membership.userId.toString(), membership]));
  const deliveries = inviteDocuments.length ? await data.emailOutbox.aggregate<{ _id: ObjectId; status: string }>([
    { $match: { institutionId, inviteId: { $in: inviteDocuments.map((invite) => invite._id) } } },
    { $sort: { createdAt: -1 } }, { $group: { _id: "$inviteId", status: { $first: "$status" } } },
  ]).toArray() : [];
  const deliveryMap = new Map(deliveries.map((delivery) => [delivery._id.toString(), delivery.status]));
  const invites = inviteDocuments.map((invite) => ({
    id: invite._id.toString(),
    email: invite.normalizedEmail,
    role: invite.role,
    status: invite.status,
    isExpired: invite.isExpired,
    expiresAt: invite.expiresAt.toISOString(),
    createdAt: invite.createdAt.toISOString(),
    deliveryStatus: deliveryMap.get(invite._id.toString()),
    profileComplete: Boolean(invite.acceptedByUserId && (membershipMap.get(invite.acceptedByUserId.toString())?.studentProfile || membershipMap.get(invite.acceptedByUserId.toString())?.staffProfile)),
  }));

  const classLabel = new Map(classOptions.map((option) => [`${option.batchId}:${option.termId}:${option.classId}`, option]));
  const groups = new Map<string, NotJoinedClass>();
  for (const invite of openStudentInvites) {
    const placement = invite.studentPlacement;
    const key = `${placement.batchId}:${placement.termId}:${placement.classId}`;
    const option = classLabel.get(key);
    const group = groups.get(key) ?? { key, label: option ? option.classCode || option.className : "Class", detail: option ? [option.programName, option.batchLabel, option.termName].join(" · ") : "Class no longer active", students: [] };
    group.students.push({ inviteId: invite._id.toString(), name: placement.fullName, rollNumber: placement.rollNumber, expired: invite.expired });
    groups.set(key, group);
  }
  const notJoined = [...groups.values()]
    .map((group) => ({ ...group, students: group.students.sort((first, second) => first.rollNumber.localeCompare(second.rollNumber, undefined, { numeric: true })) }))
    .sort((first, second) => second.students.length - first.students.length);
  const members: MemberRow[] = memberships.map((membership) => {
    const person = peopleMap.get(membership.userId.toString());
    return {
      id: membership._id.toString(),
      name: String(person?.displayName ?? membership.studentProfile?.fullName ?? membership.staffProfile?.fullName ?? "Member"),
      role: membership.role,
      contact: String(membership.studentProfile?.rollNumber ?? person?.email ?? ""),
      rollNumber: membership.studentProfile?.rollNumber ?? null,
      enrollmentNumber: membership.studentProfile?.enrollmentNumber ?? null,
      email: person?.email ? String(person.email) : null,
      designation: membership.staffProfile?.designation ?? null,
      status: membership.status,
    };
  });

  return (
    <ProductShell
      role="admin"
      context="People and access"
      user={shellUser(user, context.detail)}
    >
      <div className="page-heading">
        <div>
          <span className="eyebrow">Directory</span>
          <h1>People and roles.</h1>
          <p>
            Invite teachers and administrators, then manage the members
            connected to your college.
          </p>
        </div>
      </div>
      <div className="people-page-stack">
        {corrections.length ? <CorrectionRequests requests={corrections.map((correction) => ({ id: correction.id, studentName: correction.studentName, rollNumber: correction.rollNumber, label: correction.label, currentValue: correction.currentValue, requestedValue: correction.requestedValue, note: correction.note, applies: correction.applies, createdAt: correction.createdAt.toISOString() }))} /> : null}
        <StaffInvitePanel invites={invites} emailReady={emailConfigured()} />
        <TeacherInvitePanel emailReady={emailConfigured()} />
        <StudentInvitePanel options={classOptions} emailReady={emailConfigured()} />
        <NotJoinedPanel classes={notJoined} emailReady={emailConfigured()} />
        <StudentPhones summary={phones} />
        <section className="surface">
          <div className="surface-header">
            <h2>College members · {memberships.length}</h2>
          </div>
          {memberships.length === 0 ? (
            <div className="empty-state">
              <div>
                <span className="empty-state-icon">
                  <Inbox size={26} />
                </span>
                <h3>No members yet</h3>
                <p>Create a private invitation link for your first teacher.</p>
              </div>
            </div>
          ) : (
            <MemberDirectory members={members} />
          )}
        </section>
      </div>
    </ProductShell>
  );
}
