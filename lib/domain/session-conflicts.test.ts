import { describe, expect, it } from "vitest";
import { findSessionConflict, sessionConflictMessage, type OpenSessionSummary } from "./session-conflicts";

const open = (overrides: Partial<OpenSessionSummary>): OpenSessionSummary => ({ id: "s1", teacherId: "t1", teacherName: "Ms Sharma", classKey: "cse1", className: "CSE-1", sessionType: "LECTURE", labGroupId: null, labGroupName: null, closesAt: new Date("2026-10-27T05:15:00Z"), ...overrides });

describe("open session conflicts", () => {
  it("lets a teacher run only one session, even in another class", () => {
    expect(findSessionConflict({ teacherId: "t1", classKey: "cse2", labGroupId: null }, [open({})])?.reason).toBe("TEACHER_BUSY");
  });

  it("keeps a class to one session unless labs are for different groups", () => {
    const g1 = open({ teacherId: "t2", sessionType: "LAB", labGroupId: "g1", labGroupName: "G1" });
    expect(findSessionConflict({ teacherId: "t3", classKey: "cse1", labGroupId: null }, [open({})])?.reason).toBe("CLASS_BUSY");
    expect(findSessionConflict({ teacherId: "t3", classKey: "cse1", labGroupId: "g2" }, [g1])).toBeNull();
    expect(findSessionConflict({ teacherId: "t3", classKey: "cse1", labGroupId: "g1" }, [g1])?.reason).toBe("CLASS_BUSY");
    expect(findSessionConflict({ teacherId: "t3", classKey: "cse1", labGroupId: null }, [g1])?.reason).toBe("CLASS_BUSY");
    expect(findSessionConflict({ teacherId: "t3", classKey: "cse1", labGroupId: "g2" }, [open({ teacherId: "t2" })])?.reason).toBe("CLASS_BUSY");
    expect(findSessionConflict({ teacherId: "t3", classKey: "cse2", labGroupId: null }, [open({ teacherId: "t2" })])).toBeNull();
  });

  it("explains who holds the class and until when", () => {
    expect(sessionConflictMessage({ reason: "CLASS_BUSY", session: open({}) }, "Asia/Kolkata")).toBe("Ms Sharma already has attendance open for CSE-1 (Lecture) until 10:45 am. Wait for it to close, or ask them to close it.");
    expect(sessionConflictMessage({ reason: "TEACHER_BUSY", session: open({ sessionType: "LAB", labGroupName: "G1", labGroupId: "g1" }) }, "Asia/Kolkata")).toContain("You already have attendance open for CSE-1 (Lab · G1)");
  });
});
