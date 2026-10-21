import { ObjectId } from "mongodb";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { attendanceExportPipeline } from "./exports";

describe("export authorization pipeline", () => {
  const institutionId = new ObjectId();
  const id = new ObjectId();
  it("scopes student rows and joined sessions to the same college", () => {
    const pipeline = attendanceExportPipeline({ id: id.toString(), activeInstitutionId: institutionId.toString(), role: "student" }, {}, "Asia/Kolkata");
    expect(pipeline[0].$match).toEqual({ institutionId, studentId: id });
    expect(pipeline[1].$lookup.pipeline[0].$match.institutionId).toEqual(institutionId);
    expect(pipeline.some(stage => stage.$limit)).toBe(false);
  });
  it("restricts teachers to their own sessions and supports an exact session filter", () => {
    const sessionId = new ObjectId();
    const pipeline = attendanceExportPipeline({ id: id.toString(), activeInstitutionId: institutionId.toString(), role: "teacher" }, { sessionId: sessionId.toString() }, "Asia/Kolkata");
    expect(pipeline[0].$match.sessionId).toEqual(sessionId);
    expect(pipeline[1].$lookup.pipeline[0].$match.teacherId).toEqual(id);
  });
});