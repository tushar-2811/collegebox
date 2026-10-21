import { ObjectId, type ClientSession, type Db, type Filter } from "mongodb";
import { collections, type AttendanceSessionDocument } from "@/lib/db/models";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";

export async function finalizeSession({ institutionId, sessionId, actorId, expiredOnly = false }: {
  institutionId: ObjectId;
  sessionId: ObjectId;
  actorId?: ObjectId;
  expiredOnly?: boolean;
}) {
  return withTransaction(async (database, transaction) => {
    const data = collections(database);
    const now = new Date();
    const filter: Filter<AttendanceSessionDocument> = { _id: sessionId, institutionId, state: "OPEN" };
    if (expiredOnly) filter.closesAt = { $lte: now };
    const previous = await data.attendanceSessions.findOneAndUpdate(
      filter,
      [{ $set: { state: "CLOSED", closedAt: { $min: ["$closesAt", now] }, updatedAt: now } }],
      { returnDocument: "before", session: transaction },
    );
    if (!previous) return false;
    await data.attendanceRecords.updateMany(
      { institutionId, sessionId, status: "NOT_MARKED" },
      { $set: { status: "ABSENT", reason: "NO_CHECK_IN", updatedAt: now } },
      { session: transaction },
    );
    await data.auditEvents.insertOne({
      institutionId,
      actorId: actorId ?? previous.teacherId,
      action: expiredOnly ? "ATTENDANCE_SESSION_EXPIRED" : "ATTENDANCE_SESSION_CLOSED",
      resourceType: "attendanceSession",
      resourceId: sessionId,
      before: { state: "OPEN" },
      after: { state: "CLOSED", source: expiredOnly ? "system" : "user" },
      createdAt: now,
    }, { session: transaction });
    return true;
  });
}

export async function finalizeExpiredSessions(scope: { institutionId?: ObjectId; teacherId?: ObjectId } = {}, limit = 100) {
  const database = await getDatabase();
  const due = await collections(database).attendanceSessions.find(
    { ...scope, state: "OPEN", closesAt: { $lte: new Date() } },
    { projection: { _id: 1, institutionId: 1 } },
  ).sort({ closesAt: 1 }).limit(limit).toArray();
  let finalized = 0;
  for (const session of due) {
    if (await finalizeSession({ institutionId: session.institutionId, sessionId: session._id, expiredOnly: true })) finalized += 1;
  }
  return { examined: due.length, finalized, hasMore: due.length === limit };
}

export async function claimOpenSession(database: Db, transaction: ClientSession, institutionId: ObjectId, sessionId: ObjectId) {
  const now = new Date();
  return collections(database).attendanceSessions.findOneAndUpdate(
    { _id: sessionId, institutionId, state: "OPEN", closesAt: { $gt: now } },
    { $set: { updatedAt: now } },
    { session: transaction, returnDocument: "after" },
  );
}