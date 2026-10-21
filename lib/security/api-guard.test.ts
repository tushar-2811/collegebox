import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findOneAndUpdate: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: vi.fn(async () => null) }));
vi.mock("@/lib/db/mongodb", () => ({ getDatabase: vi.fn(async () => ({ collection: () => mocks })) }));
import { consumeRateLimit, validateMutationRequest, withApiGuard } from "./api-guard";

describe("API boundary", () => {
  beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("APP_BASE_URL", "https://collegebox.test"); mocks.findOneAndUpdate.mockResolvedValue({ hits: 1 }); });

  it("rejects absent or foreign origins on mutations", () => {
    expect(validateMutationRequest(new Request("https://collegebox.test/api", { method: "POST" }))?.status).toBe(403);
    expect(validateMutationRequest(new Request("https://collegebox.test/api", { method: "POST", headers: { origin: "https://attacker.test" } }))?.status).toBe(403);
  });

  it("accepts same-origin JSON and rejects oversized bodies", () => {
    const headers = { origin: "https://collegebox.test", "content-type": "application/json" };
    expect(validateMutationRequest(new Request("https://collegebox.test/api", { method: "POST", headers }))).toBeNull();
    expect(validateMutationRequest(new Request("https://collegebox.test/api", { method: "POST", headers: { ...headers, "content-length": "32769" } }))?.status).toBe(413);
  });

  it("uses hashed shared buckets and stops at the configured limit", async () => {
    mocks.findOneAndUpdate.mockResolvedValue({ hits: 3 });
    expect((await consumeRateLimit("check-in", "student", 2, 60_000)).allowed).toBe(false);
    expect(mocks.findOneAndUpdate.mock.calls[0][0].key).toMatch(/^[a-f0-9]{64}$/);
  });

  it("returns JSON 400 for malformed bodies rather than throwing", async () => {
    const guarded = withApiGuard(async (request) => Response.json(await request.json()));
    const response = await guarded(new Request("https://collegebox.test/api", { method: "POST", headers: { origin: "https://collegebox.test", "content-type": "application/json" }, body: "{" }));
    expect(response.status).toBe(400);
  });

  it("bounds actual UTF-8 bytes even without a content-length header", async () => {
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const response = await withApiGuard(handler)(new Request("https://collegebox.test/api", { method: "POST", headers: { origin: "https://collegebox.test", "content-type": "application/json" }, body: JSON.stringify({ text: "अ".repeat(12_000) }) }));
    expect(response.status).toBe(413);
    expect(handler).not.toHaveBeenCalled();
  });
});