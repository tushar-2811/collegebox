import { describe, expect, it } from "vitest";
import { attendanceBuffer, bufferText, goalShortText, goalSummary } from "./attendance-buffer";

describe("attendance buffer", () => {
  it("counts how many more classes can be missed", () => {
    // 18/20 = 90%; missing 4 more gives 18/24 = 75% exactly, a fifth drops below.
    expect(attendanceBuffer(18, 20, 75)).toEqual({ kind: "above", canMiss: 4 });
    expect(attendanceBuffer(15, 20, 75)).toEqual({ kind: "above", canMiss: 0 });
  });

  it("counts how many classes in a row bring a student back to the minimum", () => {
    // 13/20 = 65%; attending 8 more gives 21/28 = 75%, 7 more gives 20/27 ≈ 74.1%.
    expect(attendanceBuffer(13, 20, 75)).toEqual({ kind: "below", mustAttend: 8 });
    expect(attendanceBuffer(0, 1, 60)).toEqual({ kind: "below", mustAttend: 2 });
  });

  it("handles a 100% minimum, no classes and bad input", () => {
    expect(attendanceBuffer(9, 10, 100)).toEqual({ kind: "unreachable" });
    expect(attendanceBuffer(10, 10, 100)).toEqual({ kind: "above", canMiss: 0 });
    expect(attendanceBuffer(0, 0, 75)).toBeNull();
    expect(attendanceBuffer(5, 3, 75)).toBeNull();
  });

  it("writes one short line for the student", () => {
    expect(bufferText(attendanceBuffer(18, 20, 75), 75)).toBe("You can miss 4 more and stay at 75% or above");
    expect(bufferText(attendanceBuffer(15, 20, 75), 75)).toBe("At the limit: don't miss the next class");
    expect(bufferText(attendanceBuffer(13, 20, 75), 75)).toBe("Attend the next 8 classes to reach 75%");
    expect(bufferText(attendanceBuffer(9, 10, 100), 100)).toBe("Can't reach 100% this semester");
  });

  it("gives the goal card a headline, a follow-on line and a colour", () => {
    expect(goalSummary(attendanceBuffer(18, 20, 75), 75)).toEqual({ headline: "4 classes to spare", sub: "You can miss 4 and stay at 75% or above.", tone: "ok" });
    expect(goalSummary(attendanceBuffer(16, 20, 75), 75)).toEqual({ headline: "1 class to spare", sub: "You can miss 1 and stay at 75% or above.", tone: "warning" });
    expect(goalSummary(attendanceBuffer(15, 20, 75), 75)).toEqual({ headline: "No classes to spare", sub: "Don't miss the next one to stay at 75%.", tone: "warning" });
    expect(goalSummary(attendanceBuffer(13, 20, 75), 75)).toEqual({ headline: "Attend the next 8", sub: "classes in a row to get back to 75%.", tone: "danger" });
    expect(goalSummary(attendanceBuffer(9, 10, 100), 100)?.tone).toBe("danger");
    expect(goalSummary(null)).toBeNull();
    expect(goalShortText({ kind: "below", mustAttend: 2 })).toBe("Attend next 2");
    expect(goalShortText({ kind: "above", canMiss: 0 })).toBe("At the limit");
  });
});
