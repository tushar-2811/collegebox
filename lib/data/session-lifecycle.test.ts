import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findOneAndUpdate: vi.fn(), updateMany: vi.fn(), insertOne: vi.fn(),
  database: { collection: vi.fn() }, transaction: {},
}));
vi.mock("@/lib/db/mongodb", () => ({
  getDatabase: vi.fn(async () => mocks.database),
  withTransaction: vi.fn(async (work) => work(mocks.database, mocks.transaction)),
}));
import { finalizeSession } from "@/lib/data/session-lifecycle";

describe("session finalization", () => {
  const institutionId = new ObjectId();
  const sessionId = new ObjectId();
  const teacherId = new ObjectId();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.database.collection.mockImplementation((name: string) => ({
      attendanceSessions: { findOneAndUpdate: mocks.findOneAndUpdate },
      attendanceRecords: { updateMany: mocks.updateMany },
      auditEvents: { insertOne: mocks.insertOne },
    })[name]);
  });

  it("marks only unsubmitted records absent and identifies automated closure", async () => {
    mocks.findOneAndUpdate.mockResolvedValue({ teacherId });
    expect(await finalizeSession({ institutionId, sessionId, expiredOnly: true })).toBe(true);
    expect(mocks.findOneAndUpdate.mock.calls[0][0]).toEqual({ _id: sessionId, institutionId, state: "OPEN", closesAt: { $lte: expect.any(Date) } });
    expect(mocks.updateMany).toHaveBeenCalledWith(
      { institutionId, sessionId, status: "NOT_MARKED" },
      { $set: { status: "ABSENT", reason: "NO_CHECK_IN", updatedAt: expect.any(Date) } },
      { session: mocks.transaction },
    );
    expect(mocks.insertOne.mock.calls[0][0]).toMatchObject({ actorId: teacherId, action: "ATTENDANCE_SESSION_EXPIRED", after: { source: "system" } });
  });

  it("does not mutate records or duplicate audit events when already closed", async () => {
    mocks.findOneAndUpdate.mockResolvedValue(null);
    expect(await finalizeSession({ institutionId, sessionId, actorId: teacherId })).toBe(false);
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.insertOne).not.toHaveBeenCalled();
  });

  it("allows early explicit closure without an expired-only predicate", async () => {
    mocks.findOneAndUpdate.mockResolvedValue({ teacherId });
    await finalizeSession({ institutionId, sessionId, actorId: teacherId });
    expect(mocks.findOneAndUpdate.mock.calls[0][0]).not.toHaveProperty("closesAt");
    expect(mocks.findOneAndUpdate.mock.calls[0][1][0].$set.closedAt).toEqual({ $min: ["$closesAt", expect.any(Date)] });
    expect(mocks.insertOne.mock.calls[0][0].action).toBe("ATTENDANCE_SESSION_CLOSED");
  });
});