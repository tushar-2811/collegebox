import { describe, expect, it } from "vitest";
import { autoSplitByRoll, sessionKindLabel, sessionTypeOf } from "./lab-groups";

describe("session kinds", () => {
  it("treats sessions without a type as lectures", () => {
    expect(sessionTypeOf({})).toBe("LECTURE");
    expect(sessionKindLabel({})).toBe("Lecture");
  });
  it("labels group and whole-class labs", () => {
    expect(sessionKindLabel({ sessionType: "LAB", labGroupName: "G1" })).toBe("Lab · G1");
    expect(sessionKindLabel({ sessionType: "LAB", labGroupName: null })).toBe("Lab · Whole class");
  });
});

describe("auto-split", () => {
  const students = (count: number) => Array.from({ length: count }, (_, index) => ({ rollNumber: `R${index + 1}` }));
  const sizes = (assignment: Map<{ rollNumber: string }, string>, groups: string[]) => groups.map((group) => [...assignment.values()].filter((value) => value === group).length);

  it("splits evenly and gives the remainder to the first groups", () => {
    expect(sizes(autoSplitByRoll(students(60), ["g1", "g2", "g3"]), ["g1", "g2", "g3"])).toEqual([20, 20, 20]);
    expect(sizes(autoSplitByRoll(students(61), ["g1", "g2", "g3"]), ["g1", "g2", "g3"])).toEqual([21, 20, 20]);
    expect(sizes(autoSplitByRoll(students(62), ["g1", "g2", "g3"]), ["g1", "g2", "g3"])).toEqual([21, 21, 20]);
  });

  it("keeps roll-number order, comparing numbers naturally", () => {
    const list = [{ rollNumber: "R10" }, { rollNumber: "R2" }, { rollNumber: "R1" }, { rollNumber: "R3" }];
    const assignment = autoSplitByRoll(list, ["g1", "g2"]);
    expect(list.filter((student) => assignment.get(student) === "g1").map((student) => student.rollNumber).sort()).toEqual(["R1", "R2"]);
  });
});
