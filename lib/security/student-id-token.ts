import { createHmac, timingSafeEqual } from "node:crypto";

// Short-lived, signed tokens behind the student ID card's verification QR. A token names the student's membership and
// when it was issued, signed with a key only the server holds, so it can't be forged or edited. It's valid for a few
// minutes, and the card fetches a fresh one every minute, so a screenshot or a forwarded image soon stops working.

export const STUDENT_ID_TOKEN_TTL_MS = 5 * 60 * 1000;
// A phone whose clock runs a little ahead shouldn't make a fresh token look like it's from the future.
const CLOCK_SKEW_MS = 60 * 1000;

export type StudentIdTokenCheck =
  | { status: "valid"; membershipId: string; issuedAt: number }
  | { status: "expired"; membershipId: string; issuedAt: number }
  | { status: "invalid" };

const encode = (value: Buffer | string) => Buffer.from(value).toString("base64url");
const sign = (payload: string, key: Buffer) => createHmac("sha256", key).update(payload).digest();

// A separate key for ID tokens, derived from the server secret so no new setting is needed.
export function studentIdKey(secret: string) {
  return createHmac("sha256", secret).update("collegebox/student-id/v1").digest();
}

export function signStudentIdToken(membershipId: string, key: Buffer, now = Date.now()) {
  const payload = encode(JSON.stringify({ m: membershipId, t: now }));
  return `${payload}.${encode(sign(payload, key))}`;
}

export function checkStudentIdToken(token: string, key: Buffer, now = Date.now()): StudentIdTokenCheck {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined || token.length > 400) return { status: "invalid" };
  const expected = sign(payload, key);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { status: "invalid" };
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return { status: "invalid" };
  }
  const { m: membershipId, t: issuedAt } = (body ?? {}) as { m?: unknown; t?: unknown };
  if (typeof membershipId !== "string" || !/^[a-f0-9]{24}$/.test(membershipId) || typeof issuedAt !== "number") return { status: "invalid" };
  if (issuedAt > now + CLOCK_SKEW_MS) return { status: "invalid" };
  if (now - issuedAt > STUDENT_ID_TOKEN_TTL_MS) return { status: "expired", membershipId, issuedAt };
  return { status: "valid", membershipId, issuedAt };
}
