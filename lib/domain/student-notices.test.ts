import { describe, expect, it } from "vitest";
import { combineNotices, dateList, regularizationNotice, reviewNotice } from "./student-notices";

const day = (date: number) => new Date(Date.UTC(2026, 9, date, 4, 30));
const subject = { subjectName: "Databases", className: "CSE-1", sessionType: "LECTURE" as const };
const tz = "Asia/Kolkata";

describe("student notices", () => {
  it("lists dates briefly", () => {
    expect(dateList([day(14), day(12)], tz)).toBe("12 Oct and 14 Oct");
    expect(dateList([day(12), day(14), day(19)], tz)).toBe("12 Oct, 14 Oct and 19 Oct");
    expect(dateList([day(12), day(14), day(19), day(21)], tz)).toBe("12 Oct, 14 Oct and 2 more");
  });

  it("words a regularization decision", () => {
    expect(regularizationNotice({ subject, approved: [day(12)], declined: [], note: null, groupId: "g", timezone: tz })).toEqual({ title: "Databases · Lecture: request approved", body: "12 Oct now counts as present.", url: "/student/regularize?tab=status", tag: "decision-g" });
    expect(regularizationNotice({ subject: { ...subject, sessionType: "LAB", labGroupName: "G1" }, approved: [], declined: [day(12), day(14)], note: "Bring a note", groupId: "g", timezone: tz })).toMatchObject({ title: "Databases · Lab · G1: request declined", body: "Teacher's note: Bring a note" });
    expect(regularizationNotice({ subject, approved: [], declined: [day(12), day(14)], note: null, groupId: "g", timezone: tz }).body).toBe("12 Oct and 14 Oct stay absent.");
    expect(regularizationNotice({ subject, approved: [day(12)], declined: [day(14)], note: "Late", groupId: "g", timezone: tz })).toMatchObject({ title: "Databases · Lecture: request partly approved", body: "Approved: 12 Oct. Declined: 14 Oct (Late)." });
  });

  it("words a reviewed check-in and merges several into one", () => {
    const present = reviewNotice({ subject, present: [day(14)], absent: [], reason: null, key: "k", timezone: tz });
    expect(present).toEqual({ title: "Databases · Lecture: you're marked present", body: "Your teacher confirmed your attendance for 14 Oct.", url: "/student/history", tag: "review-k" });
    const absent = reviewNotice({ subject: { ...subject, subjectName: "Networks" }, present: [], absent: [day(14)], reason: "Not seen in class", key: "k2", timezone: tz });
    expect(absent.body).toBe("For 14 Oct. Not seen in class");
    expect(combineNotices([present])).toBe(present);
    expect(combineNotices([present, absent])).toMatchObject({ title: "Your attendance was updated", body: "Databases · Lecture: you're marked present · Networks · Lecture: marked absent", url: "/student/history" });
  });
});
