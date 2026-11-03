import { describe, expect, it } from "vitest";
import { collectionNames } from "@/lib/db/models";
import { collectionValidators, managedIndexes } from "@/lib/db/schema";

describe("MongoDB schema definitions", () => {
  it("keeps one strict validator for every supported collection", () => {
    expect(collectionNames).not.toContain("teacherAssignments");
    expect(collectionNames).not.toContain("courseOfferings");
    expect(Object.keys(collectionValidators).sort()).toEqual([...collectionNames].sort());
    for (const validator of Object.values(collectionValidators)) {
      expect(validator.bsonType).toBe("object");
      expect(validator.additionalProperties).toBe(false);
      expect(validator.properties._id.bsonType).toBe("objectId");
    }
  });

  it("requires institutionId on every tenant-owned collection", () => {
    const globalCollections = new Set(["users", "institutions", "rateLimitBuckets", "platformOperators", "errorEvents", "funnelCounters"]);
    for (const name of collectionNames) {
      if (globalCollections.has(name)) continue;
      expect(collectionValidators[name].required).toContain("institutionId");
      expect(collectionValidators[name].properties.institutionId.bsonType).toBe("objectId");
    }
  });

  it("has uniqueness boundaries for tenant identities and attendance", () => {
    const uniqueKeys = managedIndexes
      .filter((index) => index.options?.unique)
      .map((index) => `${index.collection}:${JSON.stringify(index.key)}`);

    expect(uniqueKeys).toContain('memberships:{"institutionId":1,"userId":1}');
    expect(uniqueKeys).toContain('subjects:{"institutionId":1,"programId":1,"code":1}');
    expect(uniqueKeys).toContain('studentEnrollments:{"institutionId":1,"termId":1,"userId":1}');
    expect(uniqueKeys).toContain('attendanceRecords:{"institutionId":1,"sessionId":1,"studentId":1}');
    expect(uniqueKeys).toContain('regularizationRequests:{"institutionId":1,"recordId":1}');
    expect(uniqueKeys).toContain('regularizationRequests:{"institutionId":1,"recordId":1,"attempt":1}');
  });

  it("keeps domains and classes embedded in programs", () => {
    expect(collectionNames).not.toContain("sections");
    expect(collectionValidators.programs.required).toContain("durationYears");
    expect(collectionValidators.programs.required).toContain("domains");
    const domainSchema = collectionValidators.programs.properties.domains.items;
    expect(domainSchema.required).toContain("classes");
    expect(domainSchema.properties.classes.items.required).toEqual(expect.arrayContaining(["_id", "name", "code"]));
  });

  it("scopes reusable subjects to a program rather than a domain", () => {
    expect(collectionValidators.subjects.required).toContain("programId");
    expect(collectionValidators.subjects.properties.programId.bsonType).toBe("objectId");
    expect(collectionValidators.subjects.properties).not.toHaveProperty("domainId");
  });

  it("stores attendance against an exact academic class without a course offering", () => {
    expect(collectionValidators.attendanceSessions.required).toEqual(expect.arrayContaining([
      "programId",
      "batchId",
      "termId",
      "domainId",
      "classId",
      "programName",
      "batchLabel",
      "termName",
      "domainName",
      "className",
      "classCode",
    ]));
    expect(collectionValidators.attendanceSessions.properties).not.toHaveProperty("offeringId");
    // Sessions snapshot the taught subject. It is optional in the validator so sessions created
    // before subjects were recorded stay valid; the session-start API requires it for new sessions.
    expect(collectionValidators.attendanceSessions.properties).toHaveProperty("subjectId");
    expect(collectionValidators.attendanceSessions.properties).toHaveProperty("subjectName");
    expect(collectionValidators.attendanceSessions.required).not.toContain("subjectId");
  });

  it("stores one-time staff invitations and bounded staff profiles", () => {
    expect(collectionValidators.staffInvites.required).toEqual(expect.arrayContaining(["tokenHash", "expiresAt"]));
    expect(collectionValidators.staffInvites.properties).not.toHaveProperty("token");
    expect(collectionValidators.memberships.properties.staffProfile.required).toEqual([
      "fullName",
      "designation",
      "employeeId",
      "phoneNumber",
    ]);
    const uniqueKeys = managedIndexes.filter((index) => index.options?.unique).map((index) => `${index.collection}:${JSON.stringify(index.key)}`);
    expect(uniqueKeys).toContain('staffInvites:{"tokenHash":1}');
  });
});
