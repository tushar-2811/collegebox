import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: vi.fn(async () => null) }));
vi.mock("@/lib/db/mongodb", () => ({ getDatabase: vi.fn() }));

const { validateMutationRequest } = await import("./api-guard");

const post = (headers: Record<string, string>) => new Request("https://collegebox.test/api/v1/check-ins", { method: "POST", headers: { "content-type": "application/json", "content-length": "2", ...headers }, body: "{}" });

describe("request guard and the mobile app", () => {
  it("requires the CollegeBox origin for cookie (browser) requests", () => {
    expect(validateMutationRequest(post({ origin: "https://collegebox.test" }))).toBeNull();
    expect(validateMutationRequest(post({ origin: "https://evil.example" }))?.status).toBe(403);
    expect(validateMutationRequest(post({}))?.status).toBe(403);
  });

  it("lets the mobile app's bearer-token requests through without an origin", () => {
    expect(validateMutationRequest(post({ authorization: "Bearer abc.def.ghi" }))).toBeNull();
  });

  it("still checks the origin when a bearer token arrives alongside a browser cookie", () => {
    expect(validateMutationRequest(post({ authorization: "Bearer abc.def.ghi", cookie: "cb_session=x", origin: "https://evil.example" }))?.status).toBe(403);
  });
});
