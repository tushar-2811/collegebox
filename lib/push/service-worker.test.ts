import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

// Runs public/sw.js against a fake phone to check what happens when a notification is tapped.
type FakeWindow = { url: string; focus: () => Promise<FakeWindow>; navigate?: (url: string) => Promise<FakeWindow>; postMessage: (message: unknown) => void };

function loadWorker(windows: FakeWindow[]) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const calls: string[] = [];
  const clients = {
    matchAll: vi.fn(async () => windows),
    openWindow: vi.fn(async (url: string) => { calls.push(`open ${url}`); return null; }),
    claim: vi.fn(),
  };
  const self = { addEventListener: (type: string, listener: (event: unknown) => void) => { listeners[type] = listener; }, clients, location: { origin: "https://collegebox.test" }, registration: { showNotification: vi.fn() }, skipWaiting: vi.fn() };
  runInNewContext(readFileSync(join(process.cwd(), "public/sw.js"), "utf8"), { self, URL });
  async function tap(url: string) {
    let work: Promise<unknown> = Promise.resolve();
    const close = vi.fn();
    listeners.notificationclick({ notification: { close, data: { url } }, waitUntil: (promise: Promise<unknown>) => { work = promise; } });
    await work;
    expect(close).toHaveBeenCalled();
  }
  return { tap, calls, clients };
}

function fakeWindow(url: string, calls: string[], options: { canFocus?: boolean; controlled?: boolean } = {}): FakeWindow {
  const window: FakeWindow = {
    url,
    focus: async () => { if (options.canFocus === false) throw new Error("Not allowed to focus a window."); calls.push("focus"); return window; },
    navigate: async (target: string) => { if (options.controlled === false) throw new TypeError("Not controlled"); calls.push(`navigate ${target}`); window.url = target; return window; },
    postMessage: (message: unknown) => { calls.push(`message ${JSON.stringify(message)}`); },
  };
  return window;
}

describe("tapping an attendance notification", () => {
  const checkIn = "https://collegebox.test/student/check-in?session=abc";

  it("brings the open app to the front first, then shows the check-in screen", async () => {
    const calls: string[] = [];
    const worker = loadWorker([fakeWindow("https://collegebox.test/student", calls)]);
    await worker.tap("/student/check-in?session=abc");
    expect(calls).toEqual(["focus", `navigate ${checkIn}`]);
    expect(worker.clients.openWindow).not.toHaveBeenCalled();
  });

  it("opens the app when it isn't running, or when its window can't be focused", async () => {
    const closed = loadWorker([]);
    await closed.tap("/student/check-in?session=abc");
    expect(closed.calls).toEqual([`open ${checkIn}`]);

    const calls: string[] = [];
    const blocked = loadWorker([fakeWindow("https://collegebox.test/student", calls, { canFocus: false })]);
    await blocked.tap("/student/check-in?session=abc");
    expect(blocked.calls).toEqual([`open ${checkIn}`]);
  });

  it("asks a page it doesn't control to go to the screen itself, and ignores other sites' windows", async () => {
    const calls: string[] = [];
    const worker = loadWorker([fakeWindow("https://elsewhere.example/", calls), fakeWindow("https://collegebox.test/student", calls, { controlled: false })]);
    await worker.tap("/student/check-in?session=abc");
    expect(calls).toEqual(["focus", `message ${JSON.stringify({ type: "collegebox:open", url: checkIn })}`]);
  });
});
