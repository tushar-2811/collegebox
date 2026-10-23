import { redirect } from "next/navigation";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getAttendanceExportOptions, getAttendanceExportCount } from "@/lib/data/exports";
import { parseAttendanceExportFilters } from "@/lib/domain/report-filters";
import { getUserContext, shellUser } from "@/lib/data/live";
import { ReportsClient } from "./reports-client";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireOnboardedUser();
  if (user.role === "student") redirect("/student/history");
  if (user.role === "teacher") redirect("/teacher/reports");
  const parsedFilters = parseAttendanceExportFilters(await searchParams);
  const filters = parsedFilters.success ? parsedFilters.data : {};
  const [context, recordCount, options] = await Promise.all([getUserContext(user), parsedFilters.success ? getAttendanceExportCount(user, filters) : Promise.resolve(0), getAttendanceExportOptions(user)]);
  return <ReportsClient role={user.role} shellUser={shellUser(user, context.detail)} recordCount={recordCount} filters={filters} options={options} filterError={parsedFilters.success ? null : parsedFilters.error.issues[0]?.message ?? "Invalid report filters."} />;
}
