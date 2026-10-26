import { Inbox } from "lucide-react";
import { ObjectId } from "mongodb";
import { ProductShell } from "@/components/product-shell";
import { requireRole } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { getTeacherClassOptions, getUserContext, shellUser } from "@/lib/data/live";
import { StaffInvitePanel } from "./staff-invite-panel";
import { StaffStatusButton } from "./staff-status-button";
import { emailConfigured } from "@/lib/email/outbox";
import { StudentInvitePanel } from "./student-invite-panel";
import { TeacherInvitePanel } from "./teacher-invite-panel";

export default async function AdminPeoplePage() {
  const user = await requireRole("admin");
  const context = await getUserContext(user);
  const database = await getDatabase();
  const data = collections(database);
  const institutionId = new ObjectId(user.activeInstitutionId!);
  const classOptions = await getTeacherClassOptions(user);
  const [memberships, inviteDocuments] = await Promise.all([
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
        { $limit: 100 },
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
        <StaffInvitePanel invites={invites} emailReady={emailConfigured()} />
        <TeacherInvitePanel emailReady={emailConfigured()} />
        <StudentInvitePanel options={classOptions} emailReady={emailConfigured()} />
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
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Email / roll</th>
                    <th>Designation</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {memberships.map((membership) => {
                    const person = peopleMap.get(membership.userId.toString());
                    const name = String(
                      person?.displayName ??
                        membership.studentProfile?.fullName ??
                        membership.staffProfile?.fullName ??
                        "Member",
                    );
                    return (
                      <tr key={membership._id.toString()}>
                        <td>
                          <strong>{name}</strong>
                        </td>
                        <td>
                          {membership.role === "admin"
                            ? "Administrator"
                            : membership.role === "teacher"
                              ? "Teacher"
                              : "Student"}
                        </td>
                        <td>
                          {String(
                            membership.studentProfile?.rollNumber ??
                              person?.email ??
                              "",
                          )}
                        </td>
                        <td>
                          {String(membership.staffProfile?.designation ?? "—")}
                        </td>
                        <td>
                          <span
                            className={`status-chip ${membership.status === "APPROVED" ? "success" : "warning"}`}
                          >
                            {membership.status}
                          </span>
                        </td>
                        <td>
                          {membership.role === "teacher" || membership.role === "student" ? (
                            <StaffStatusButton
                              membershipId={membership._id.toString()}
                              status={membership.status}
                              name={name}
                            />
                          ) : null}
                          {membership.role === "student" && membership.status === "PENDING" ? <StaffStatusButton membershipId={membership._id.toString()} status={membership.status} name={name} requestedAction="reject" /> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </ProductShell>
  );
}
