import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { decryptEmail, emailConfigured, emailOrigin, encryptEmail, invitationMessage } from "./outbox";

describe("invitation email safety", () => {
  beforeEach(() => vi.stubEnv("EMAIL_ENCRYPTION_KEY", "test-key-".repeat(5)));
  afterEach(() => vi.unstubAllEnvs());
  it("encrypts recoverable links without storing raw tokens", () => {
    const message = invitationMessage("Test College", "teacher", "https://collegebox.test/invite/private-token");
    const encrypted = encryptEmail(message);
    expect(JSON.stringify(encrypted)).not.toContain("private-token");
    expect(decryptEmail(encrypted)).toEqual(message);
    expect(encryptEmail(message).ciphertext).not.toBe(encrypted.ciphertext);
  });
  it("rejects a tampered payload", () => {
    const payload = encryptEmail(invitationMessage("College", "admin", "https://test.example/invite/token"));
    expect(() => decryptEmail({ ...payload, ciphertext: Buffer.from("tampered").toString("base64") })).toThrow();
  });
  it("escapes college names in HTML", () => expect(invitationMessage('<script>alert("x")</script>', "teacher", "https://collegebox.test").html).not.toContain("<script>"));
  it("requires configured sender and rejects origins with paths", () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(emailConfigured()).toBe(false);
    vi.stubEnv("APP_BASE_URL", "https://collegebox.test/path");
    expect(() => emailOrigin()).toThrow();
  });
});