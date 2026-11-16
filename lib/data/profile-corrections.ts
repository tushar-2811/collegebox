import { MongoServerError, ObjectId } from "mongodb";
import type { AppUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections, type ProfileCorrectionDocument } from "@/lib/db/models";
import { getStudentIdCard } from "@/lib/data/student-id";
import { CORRECTION_FIELDS, MAX_PENDING_CORRECTIONS, type CorrectionField, type CorrectionStatus } from "@/lib/domain/profile-corrections";

// Students ask their college to correct a detail; admins approve or decline. Approving a name, roll number or
// enrollment number changes it on the student's profile and on their past attendance records (which keep a copy for
// registers and reports) in one transaction, with an audit entry.

export class CorrectionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type CorrectionView = {
  id: string;
  field: CorrectionField;
  label: string;
  currentValue: string | null;
  requestedValue: string;
  note: string | null;
  status: CorrectionStatus;
  adminNote: string | null;
  createdAt: Date;
  decidedAt: Date | null;
};

export type PendingCorrectionView = CorrectionView & { studentName: string; rollNumber: string; applies: boolean };

const view = (document: ProfileCorrectionDocument & { _id: ObjectId }): CorrectionView => ({
  id: document._id.toString(),
  field: document.field,
  label: CORRECTION_FIELDS[document.field].label,
  currentValue: document.currentValue,
  requestedValue: document.requestedValue,
  note: document.note,
  status: document.status,
  adminNote: document.adminNote,
  createdAt: document.createdAt,
  decidedAt: document.decidedAt,
});

export async function createCorrection(user: AppUser, input: { field: CorrectionField; value: string; note: string | null }) {
  if (user.role !== "student" || !user.activeInstitutionId) throw new CorrectionError("Only students can request a correction here.", 403);
  const card = await getStudentIdCard(user);
  if (!card) throw new CorrectionError("Your student profile isn't ready yet.", 409);
  const current: Record<CorrectionField, string | null> = {
    fullName: card.fullName, rollNumber: card.rollNumber, enrollmentNumber: card.enrollmentNumber,
    class: card.className || null, course: [card.program, card.branch].filter(Boolean).join(" · ") || null, semester: card.semester || null, other: null,
  };
  const currentValue = current[input.field];
  if (currentValue && currentValue.trim().toLowerCase() === input.value.toLowerCase()) throw new CorrectionError(`That's already your ${CORRECTION_FIELDS[input.field].label.toLowerCase()}.`, 400);

  const data = collections(await getDatabase());
  const institutionId = new ObjectId(user.activeInstitutionId);
  const userId = new ObjectId(user.id);
  if (await data.profileCorrections.countDocuments({ institutionId, userId, status: "PENDING" }) >= MAX_PENDING_CORRECTIONS) {
    throw new CorrectionError("You already have several requests waiting. Wait for your admin to review them first.", 429);
  }
  const now = new Date();
  try {
    const { insertedId } = await data.profileCorrections.insertOne({
      institutionId, userId, membershipId: new ObjectId(card.membershipId), field: input.field, currentValue, requestedValue: input.value, note: input.note,
      status: "PENDING", decidedBy: null, decidedAt: null, adminNote: null, createdAt: now, updatedAt: now,
    });
    return insertedId.toString();
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new CorrectionError(`You already have a ${CORRECTION_FIELDS[input.field].label.toLowerCase()} request waiting.`, 409);
    throw error;
  }
}

export async function listMyCorrections(user: AppUser, limit = 10): Promise<CorrectionView[]> {
  const documents = await collections(await getDatabase()).profileCorrections.find({ userId: new ObjectId(user.id) }).sort({ createdAt: -1 }).limit(limit).toArray();
  return documents.map(view);
}

export async function listPendingCorrections(institutionId: ObjectId, limit = 100): Promise<PendingCorrectionView[]> {
  const data = collections(await getDatabase());
  const documents = await data.profileCorrections.find({ institutionId, status: "PENDING" }).sort({ createdAt: 1 }).limit(limit).toArray();
  const memberships = documents.length ? await data.memberships.find({ _id: { $in: documents.map((document) => document.membershipId) } }, { projection: { "studentProfile.fullName": 1, "studentProfile.rollNumber": 1 } }).toArray() : [];
  const byId = new Map(memberships.map((membership) => [membership._id.toString(), membership.studentProfile]));
  return documents.map((document) => {
    const profile = byId.get(document.membershipId.toString());
    return { ...view(document), studentName: String(profile?.fullName ?? "Student"), rollNumber: String(profile?.rollNumber ?? ""), applies: CORRECTION_FIELDS[document.field].applies };
  });
}

// Approve or decline one request. Returns the request's new status.
export async function decideCorrection(admin: AppUser, correctionId: string, action: "approve" | "decline", note: string | null): Promise<CorrectionStatus> {
  if (admin.role !== "admin" || !admin.activeInstitutionId) throw new CorrectionError("Only a college admin can review corrections.", 403);
  if (!ObjectId.isValid(correctionId)) throw new CorrectionError("Request not found.", 404);
  const institutionId = new ObjectId(admin.activeInstitutionId);
  const actorId = new ObjectId(admin.id);
  const id = new ObjectId(correctionId);
  const now = new Date();
  try {
    return await withTransaction(async (database, session) => {
      const data = collections(database);
      const correction = await data.profileCorrections.findOne({ _id: id, institutionId }, { session });
      if (!correction) throw new CorrectionError("Request not found.", 404);
      if (correction.status !== "PENDING") throw new CorrectionError("This request has already been reviewed.", 409);
      const applies = CORRECTION_FIELDS[correction.field].applies;
      const status: CorrectionStatus = action === "decline" ? "DECLINED" : applies ? "APPLIED" : "RESOLVED";

      if (status === "APPLIED") {
        const value = correction.requestedValue;
        const changes = correction.field === "fullName" ? { "studentProfile.fullName": value }
          : correction.field === "rollNumber" ? { "studentProfile.rollNumber": value, "studentProfile.normalizedRollNumber": value.toLowerCase() }
          : { "studentProfile.enrollmentNumber": value, "studentProfile.normalizedEnrollmentNumber": value.toLowerCase() };
        const updated = await data.memberships.updateOne({ _id: correction.membershipId, institutionId, role: "student", studentProfile: { $exists: true } }, { $set: { ...changes, updatedAt: now } }, { session });
        if (!updated.matchedCount) throw new CorrectionError("This student's profile no longer exists.", 409);
        // Registers and reports read the copy kept on each attendance record, so they show the corrected value too.
        if (correction.field === "fullName") await data.attendanceRecords.updateMany({ institutionId, studentId: correction.userId }, { $set: { studentName: value, updatedAt: now } }, { session });
        if (correction.field === "rollNumber") await data.attendanceRecords.updateMany({ institutionId, studentId: correction.userId }, { $set: { rollNumber: value, updatedAt: now } }, { session });
      }

      await data.profileCorrections.updateOne({ _id: id, status: "PENDING" }, { $set: { status, decidedBy: actorId, decidedAt: now, adminNote: note, updatedAt: now } }, { session });
      await data.auditEvents.insertOne({
        institutionId, actorId, action: `PROFILE_CORRECTION_${status}`, resourceType: "profileCorrection", resourceId: id,
        before: { field: correction.field, value: correction.currentValue }, after: { field: correction.field, value: status === "DECLINED" ? correction.currentValue : correction.requestedValue, note }, createdAt: now,
      }, { session });
      return status;
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new CorrectionError("That number already belongs to another student. Check the roster before approving.", 409);
    }
    throw error;
  }
}
