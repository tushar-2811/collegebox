import { describe, expect, it, vi } from "vitest";
import { buildClassSemesterReport, buildRegister, registerCell, type ReportRecord, type ReportSession } from "./class-reports";

vi.mock("server-only", () => ({}));
import { groupBySubject, UNRECORDED_SUBJECT } from "@/lib/data/student-report";

const os = { subjectId: "os", subjectName: "Operating Systems", subjectCode: "OS-2212" };
const db = { subjectId: "db", subjectName: "Databases", subjectCode: "DB-2204" };
const session = (id: string, day: number, subject: typeof os, teacherName = "Teacher A"): ReportSession => ({ id, openedAt: new Date(Date.UTC(2026, 9, day, 4)), teacherName, ...subject });
const record = (sessionId: string, studentId: string, status: ReportRecord["status"]): ReportRecord => ({ sessionId, studentId, studentName: `Student ${studentId}`, rollNumber: `R${studentId}`, status });

describe("register cells", () => {
  it("maps statuses to P/A/R/–", () => {
    expect(registerCell("PRESENT_VERIFIED")).toBe("P");
    expect(registerCell("PRESENT_MANUAL")).toBe("P");
    expect(registerCell("ABSENT")).toBe("A");
    expect(registerCell("PRESENT_UNVERIFIED")).toBe("R");
    expect(registerCell(undefined)).toBe("–");
    expect(registerCell("NOT_MARKED")).toBe("–");
  });
});

describe("class register", () => {
  it("orders sessions by date and totals only classes the student was on the roster for", () => {
    const sessions = [session("s2", 2, os), session("s1", 1, os), session("s3", 3, os)];
    const records = [
      record("s1", "1", "PRESENT_VERIFIED"), record("s2", "1", "PRESENT_UNVERIFIED"), record("s3", "1", "ABSENT"),
      // Student 2 joined after the first class.
      record("s2", "2", "PRESENT_MANUAL"), record("s3", "2", "PRESENT_VERIFIED"),
    ];
    const register = buildRegister(sessions, records);
    expect(register.sessions.map((entry) => entry.id)).toEqual(["s1", "s2", "s3"]);
    expect(register.rows[0]).toMatchObject({ cells: ["P", "R", "A"], totals: { present: 1, total: 3, pendingReview: 1 } });
    expect(register.rows[0].percentage).toBeCloseTo(33.33, 1);
    expect(register.rows[1]).toMatchObject({ cells: ["–", "P", "P"], totals: { present: 2, total: 2 }, percentage: 100 });
  });
});

describe("class semester report", () => {
  it("gives each student present/total per subject across teachers", () => {
    const sessions = [session("a", 1, os, "Teacher A"), session("b", 2, db, "Teacher B"), session("c", 3, os, "Teacher C"), { ...session("d", 4, os), subjectId: null, subjectName: null, subjectCode: null }];
    const records = [record("a", "1", "PRESENT_VERIFIED"), record("b", "1", "ABSENT"), record("c", "1", "PRESENT_VERIFIED"), record("d", "1", "PRESENT_VERIFIED"), record("b", "2", "PRESENT_VERIFIED")];
    const report = buildClassSemesterReport(sessions, records);
    expect(report.subjects.map((subject) => subject.name)).toEqual(["Databases", "Operating Systems", "Subject not recorded"]);
    expect(report.subjects[1]).toMatchObject({ classes: 2, teachers: ["Teacher A", "Teacher C"], sessionType: "LECTURE" });
    const first = report.rows.find((row) => row.student.id === "1")!;
    expect(first.subjects.map((totals) => `${totals.present}/${totals.total}`)).toEqual(["0/1", "2/2", "1/1"]);
    expect(first.overall).toMatchObject({ present: 3, total: 4 });
    const second = report.rows.find((row) => row.student.id === "2")!;
    expect(second.subjects.map((totals) => totals.total)).toEqual([1, 0, 0]);
  });
});

describe("student semester grouping", () => {
  it("groups by subject, counts review as absent and puts unrecorded subjects last", () => {
    const grouped = groupBySubject([
      { status: "PRESENT_VERIFIED", ...os }, { status: "PRESENT_UNVERIFIED", ...os }, { status: "NOT_MARKED", ...os },
      { status: "ABSENT", subjectId: null, subjectName: null, subjectCode: null },
      { status: "PRESENT_MANUAL", ...db },
    ]);
    expect(grouped.subjects.map((subject) => [subject.subject, subject.present, subject.total])).toEqual([["Databases", 1, 1], ["Operating Systems", 1, 2], [UNRECORDED_SUBJECT, 0, 1]]);
    expect(grouped.overall).toMatchObject({ present: 2, total: 4, pendingReview: 1, percentage: 50 });
  });
});
