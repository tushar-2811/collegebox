import { NextResponse } from "next/server";
import { getAttendanceMinimum } from "@/lib/data/attendance-minimum";
import { getLowAttendance } from "@/lib/data/low-attendance";
import { decodeKey, getClassReportOptions, getClassSemesterReport, getTeacherRegister, getTeacherRegisterOptions, type ClassKey, type RegisterKey } from "@/lib/data/teacher-register";
import { mobileUser, noStore, searchOf } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

const isoDate = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);

// The app's Reports screen, as the website's /teacher/reports: the class choices for each tab and, with ?class=, the
// preview of the register (?tab=register&from=&to=), class semester report (?tab=class) or low attendance (?tab=low).
// Excel files come from the same /api/v1/reports/* downloads as the website.
async function teacherReports(request: Request) {
  const guard = await mobileUser("teacher");
  if (guard.response) return guard.response;
  const { user } = guard;
  const search = searchOf(request);
  const tab = search.get("tab") === "class" || search.get("tab") === "low" ? search.get("tab")! : "register";
  const from = isoDate(search.get("from"));
  const to = isoDate(search.get("to"));
  const [registerOptions, classOptions, minimum] = await Promise.all([getTeacherRegisterOptions(user), getClassReportOptions(user), getAttendanceMinimum(user)]);
  const options = tab === "register" ? registerOptions : classOptions;
  const selected = options.find((option) => option.value === search.get("class"));
  const register = tab === "register" && selected ? await getTeacherRegister(user, decodeKey(selected.value, true) as RegisterKey, { from, to }) : null;
  const classReport = tab === "class" && selected ? await getClassSemesterReport(user, decodeKey(selected.value, false) as ClassKey) : null;
  const low = tab === "low" && selected ? await getLowAttendance(user, decodeKey(selected.value, false) as ClassKey) : null;
  // The report builders also return ids used for audit logging on the server; the app doesn't need them.
  const withoutIds = <T extends { institutionId?: unknown; actorId?: unknown }>(value: T | null) => {
    if (!value) return null;
    const { institutionId: _institutionId, actorId: _actorId, ...rest } = value;
    void _institutionId;
    void _actorId;
    return rest;
  };
  return NextResponse.json({
    tab,
    registerOptions: registerOptions.map((option) => ({ value: option.value, label: option.label })),
    classOptions: classOptions.map((option) => ({ value: option.value, label: option.label, batchLabel: option.batchLabel, programName: option.programName, termName: option.termName, className: option.className })),
    minimum,
    selected: selected?.value ?? null,
    from: from ?? null,
    to: to ?? null,
    register: withoutIds(register as (typeof register & { institutionId?: unknown; actorId?: unknown }) | null),
    classReport: withoutIds(classReport),
    low: withoutIds(low),
  }, noStore);
}

export const GET = withApiGuard(teacherReports, { limit: 60 });
