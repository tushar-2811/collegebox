import { describe, expect, it } from "vitest";
import { checkStudentIdToken, signStudentIdToken, STUDENT_ID_TOKEN_TTL_MS, studentIdKey } from "./student-id-token";

const key = studentIdKey("x".repeat(32));
const membership = "64b7f0c2a1b2c3d4e5f60718";
const now = Date.UTC(2026, 10, 16, 6, 0, 0);

describe("student ID tokens", () => {
  it("accepts a fresh token and names the membership", () => {
    const token = signStudentIdToken(membership, key, now);
    expect(checkStudentIdToken(token, key, now + 30_000)).toEqual({ status: "valid", membershipId: membership, issuedAt: now });
  });

  it("expires after the time limit", () => {
    const token = signStudentIdToken(membership, key, now);
    expect(checkStudentIdToken(token, key, now + STUDENT_ID_TOKEN_TTL_MS + 1).status).toBe("expired");
  });

  it("rejects edited, forged or malformed tokens", () => {
    const token = signStudentIdToken(membership, key, now);
    const [payload, signature] = token.split(".");
    const otherPayload = Buffer.from(JSON.stringify({ m: "111111111111111111111111", t: now })).toString("base64url");
    expect(checkStudentIdToken(`${otherPayload}.${signature}`, key, now).status).toBe("invalid");
    expect(checkStudentIdToken(signStudentIdToken(membership, studentIdKey("y".repeat(32)), now), key, now).status).toBe("invalid");
    expect(checkStudentIdToken(`${payload}`, key, now).status).toBe("invalid");
    expect(checkStudentIdToken("not.a.token", key, now).status).toBe("invalid");
    expect(checkStudentIdToken(`${payload}.${signature}x`, key, now).status).toBe("invalid");
  });

  it("rejects tokens dated well in the future", () => {
    const token = signStudentIdToken(membership, key, now + 10 * 60_000);
    expect(checkStudentIdToken(token, key, now).status).toBe("invalid");
    expect(checkStudentIdToken(signStudentIdToken(membership, key, now + 30_000), key, now).status).toBe("valid");
  });
});
