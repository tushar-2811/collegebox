import { afterEach, describe, expect, it, vi } from "vitest";

function fakeAudio() {
  const started: number[] = [];
  class FakeContext {
    currentTime = 0;
    destination = {};
    resume = vi.fn(() => Promise.resolve());
    createGain() { return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: (target: unknown) => target }; }
    createOscillator() {
      const oscillator = { type: "", frequency: { value: 0 }, connect: (target: unknown) => target, start: () => started.push(oscillator.frequency.value), stop: vi.fn() };
      return oscillator;
    }
  }
  return { FakeContext, started };
}

describe("checkInFeedback", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it("buzzes and plays a rising chime when the student is present", async () => {
    const vibrate = vi.fn();
    const { FakeContext, started } = fakeAudio();
    vi.stubGlobal("navigator", { vibrate });
    vi.stubGlobal("window", { AudioContext: FakeContext });
    const { checkInFeedback } = await import("./check-in-feedback");
    checkInFeedback("present");
    expect(vibrate).toHaveBeenCalledWith([40, 60, 40]);
    expect(started).toEqual([784, 1175]);
  });

  it("uses one lower note for review, and stays quiet where sound or vibration is missing", async () => {
    const { FakeContext, started } = fakeAudio();
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("window", { AudioContext: FakeContext });
    const { checkInFeedback } = await import("./check-in-feedback");
    expect(() => checkInFeedback("review")).not.toThrow();
    expect(started).toEqual([587]);
    vi.stubGlobal("window", {});
    expect(() => checkInFeedback("present")).not.toThrow();
  });
});
