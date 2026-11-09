import type { CollegeBoxCollections } from "@/lib/db/models";
import { ageOn, waitlistOpenTo, type CreditWaitlistConfig } from "@/lib/student-money/config";

// For CollegeBox operators: how many students asked to hear about a first credit line, per college and over time,
// measured against the students the config currently shows the card to.

export type WaitlistCollegeRow = {
  id: string;
  name: string;
  students: number;
  eligible: number;
  joined: number;
  joinedThisWeek: number;
  left: number;
  lastJoinedAt: Date | null;
};
export type WaitlistSignUp = { id: string; name: string; rollNumber: string; college: string; joinedAt: Date; consentVersion: string };
export type WaitlistOverview = {
  colleges: WaitlistCollegeRow[];
  totals: { students: number; eligible: number; underAge: number; noDateOfBirth: number; joined: number; joinedThisWeek: number; joinedPreviousWeek: number; left: number };
  days: { day: string; joins: number }[];
  versions: { version: string; joined: number }[];
  recent: WaitlistSignUp[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const TREND_DAYS = 30;
const RECENT_LIMIT = 50;
const indianDay = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);

export async function creditWaitlistOverview(data: CollegeBoxCollections, config: CreditWaitlistConfig, now = new Date()): Promise<WaitlistOverview> {
  const [institutions, students, entries] = await Promise.all([
    data.institutions.find({ registrationStatus: "APPROVED" }, { projection: { name: 1 } }).sort({ name: 1 }).toArray(),
    data.memberships.find({ role: "student", status: "APPROVED" }, { projection: { institutionId: 1, userId: 1, "studentProfile.dateOfBirth": 1, "studentProfile.fullName": 1, "studentProfile.rollNumber": 1 } }).toArray(),
    data.creditWaitlist.find({}).toArray(),
  ]);
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const twoWeeksAgo = now.getTime() - 14 * DAY_MS;
  const rowFor = new Map<string, WaitlistCollegeRow>(institutions.map((institution) => [institution._id.toString(), { id: institution._id.toString(), name: institution.name, students: 0, eligible: 0, joined: 0, joinedThisWeek: 0, left: 0, lastJoinedAt: null }]));
  const minAge = config.rules.minAge;
  // Why students don't see the card, beyond the college and date rules: too young, or no date of birth on file.
  let underAge = 0;
  let noDateOfBirth = 0;

  for (const student of students) {
    const row = rowFor.get(student.institutionId.toString());
    if (!row) continue;
    row.students += 1;
    const dateOfBirth = student.studentProfile?.dateOfBirth ?? null;
    if (!dateOfBirth) noDateOfBirth += 1;
    else if (minAge > 0 && ageOn(dateOfBirth, now) < minAge) underAge += 1;
    if (waitlistOpenTo(config, { institutionId: row.id, userId: student.userId.toString(), dateOfBirth }, now)) row.eligible += 1;
  }

  const trendStart = now.getTime() - (TREND_DAYS - 1) * DAY_MS;
  const joinsByDay = new Map<string, number>();
  const versions = new Map<string, number>();
  let joinedPreviousWeek = 0;
  for (const entry of entries) {
    const row = rowFor.get(entry.institutionId.toString());
    if (entry.status === "LEFT") {
      if (row) row.left += 1;
      continue;
    }
    const joinedAt = entry.joinedAt.getTime();
    versions.set(entry.consentVersion, (versions.get(entry.consentVersion) ?? 0) + 1);
    if (joinedAt >= trendStart) joinsByDay.set(indianDay(entry.joinedAt), (joinsByDay.get(indianDay(entry.joinedAt)) ?? 0) + 1);
    if (joinedAt >= twoWeeksAgo && joinedAt < weekAgo) joinedPreviousWeek += 1;
    if (!row) continue;
    row.joined += 1;
    if (joinedAt >= weekAgo) row.joinedThisWeek += 1;
    if (!row.lastJoinedAt || entry.joinedAt > row.lastJoinedAt) row.lastJoinedAt = entry.joinedAt;
  }

  const days = Array.from({ length: TREND_DAYS }, (_, index) => {
    const day = indianDay(new Date(trendStart + index * DAY_MS));
    return { day, joins: joinsByDay.get(day) ?? 0 };
  });

  const profileOf = new Map(students.map((student) => [student.userId.toString(), student.studentProfile]));
  const recentEntries = entries.filter((entry) => entry.status === "JOINED").sort((first, second) => second.joinedAt.getTime() - first.joinedAt.getTime()).slice(0, RECENT_LIMIT);
  const users = await data.users.find({ _id: { $in: recentEntries.map((entry) => entry.userId) } }, { projection: { displayName: 1 } }).toArray();
  const userName = new Map(users.map((user) => [user._id.toString(), user.displayName]));
  const recent = recentEntries.map((entry) => {
    const profile = profileOf.get(entry.userId.toString());
    return {
      id: entry._id.toString(),
      name: profile?.fullName ?? userName.get(entry.userId.toString()) ?? "Unknown student",
      rollNumber: profile?.rollNumber ?? "—",
      college: rowFor.get(entry.institutionId.toString())?.name ?? "Unknown college",
      joinedAt: entry.joinedAt,
      consentVersion: entry.consentVersion,
    };
  });

  const colleges = [...rowFor.values()].sort((first, second) => second.joined - first.joined || first.name.localeCompare(second.name));
  const sum = (key: "students" | "eligible" | "joined" | "joinedThisWeek" | "left") => colleges.reduce((total, row) => total + row[key], 0);
  return {
    colleges,
    totals: { students: sum("students"), eligible: sum("eligible"), underAge, noDateOfBirth, joined: sum("joined"), joinedThisWeek: sum("joinedThisWeek"), joinedPreviousWeek, left: sum("left") },
    days,
    versions: [...versions.entries()].map(([version, joined]) => ({ version, joined })).sort((first, second) => second.joined - first.joined),
    recent,
  };
}
