import { describe, expect, it } from "vitest";
import { explainStatus } from "./status-explanation";

describe("explainStatus", () => {
  it("turns check-in results into plain words", () => {
    expect(explainStatus({ status: "PRESENT_VERIFIED", reason: "WITHIN_THRESHOLD" })).toBeNull();
    expect(explainStatus({ status: "PRESENT_UNVERIFIED", reason: "OUTSIDE_THRESHOLD", distanceMetres: 182.4 })).toBe("Your phone was about 182 m from the classroom. Your teacher will confirm it; until then it counts as absent.");
    expect(explainStatus({ status: "PRESENT_UNVERIFIED", reason: "SHARED_DEVICE" })).toMatch(/^Another student checked in on the same phone/);
    expect(explainStatus({ status: "ABSENT", reason: "NO_CHECK_IN" })).toBe("You didn't check in before attendance closed.");
    expect(explainStatus({ status: "ABSENT", reason: "NO_CHECK_IN", manual: true })).toBe("Your teacher didn't mark you present in this class.");
  });

  it("explains what the teacher did, quoting only their own words", () => {
    expect(explainStatus({ status: "PRESENT_MANUAL", reason: "Regularized: battery died", regularizedBy: "STUDENT_REQUEST" })).toBe("Your regularization request was approved.");
    expect(explainStatus({ status: "PRESENT_MANUAL", reason: "Confirmed by teacher in class." })).toBe("Your teacher confirmed you were present.");
    expect(explainStatus({ status: "PRESENT_MANUAL", reason: "Saw her at the front" })).toBe("Your teacher confirmed you were present: “Saw her at the front”");
    expect(explainStatus({ status: "ABSENT", reason: "Not seen in class" })).toBe("Your teacher marked you absent: “Not seen in class”");
    expect(explainStatus({ status: "ABSENT", reason: "Marked absent by teacher in class." })).toBe("Your teacher marked you absent.");
    expect(explainStatus({ status: "ABSENT", reason: "NO_CHECK_IN", regularization: { status: "PENDING" } })).toMatch(/hasn't decided yet/);
    expect(explainStatus({ status: "ABSENT", reason: "x", regularization: { status: "REJECTED" } })).toBeNull();
  });
});
