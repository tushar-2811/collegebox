import { describe, expect, it } from "vitest";
import { firebaseAuthErrorMessage } from "./auth-errors";

describe("firebaseAuthErrorMessage", () => {
  it("explains an uninitialized Firebase Authentication project", () => {
    expect(firebaseAuthErrorMessage({ code: "auth/configuration-not-found" })).toContain(
      "not initialized",
    );
  });

  it("preserves server response messages", () => {
    expect(firebaseAuthErrorMessage(new Error("Use a verified Google account."))).toBe(
      "Use a verified Google account.",
    );
  });
});

