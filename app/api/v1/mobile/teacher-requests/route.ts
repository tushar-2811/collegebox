import { NextResponse } from "next/server";
import { getTeacherRegularizationRequests } from "@/lib/data/regularization";
import { decodeKey, getRegularizableRecords, getTeacherRegisterOptions, type RegisterKey } from "@/lib/data/teacher-register";
import { mobileUser, noStore, searchOf } from "@/lib/mobile/api";
import { withApiGuard } from "@/lib/security/api-guard";

// The app's Requests screen, as the website's /teacher/requests: students' regularization requests (waiting and
// recently decided), and for "Mark present" the teacher's classes and, with ?class=, the students who can be marked.
async function teacherRequests(request: Request) {
  const guard = await mobileUser("teacher");
  if (guard.response) return guard.response;
  const { user } = guard;
  const selectedValue = searchOf(request).get("class");
  const [requests, options] = await Promise.all([getTeacherRegularizationRequests(user), getTeacherRegisterOptions(user)]);
  const selected = options.find((option) => option.value === selectedValue);
  const regularizable = selected ? await getRegularizableRecords(user, decodeKey(selected.value, true) as RegisterKey) : null;
  return NextResponse.json({
    pending: requests.pending,
    decided: requests.decided,
    options: options.map((option) => ({ value: option.value, label: option.label })),
    selected: selected?.value ?? null,
    regularizable,
  }, noStore);
}

export const GET = withApiGuard(teacherRequests, { limit: 60 });
