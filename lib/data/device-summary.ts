import "server-only";

import type { ObjectId } from "mongodb";
import type { CollegeBoxCollections } from "@/lib/db/models";

export type StudentPhoneSummary = { approvedStudents: number; reported: number; android: number; iphone: number; iphoneNotInstalled: number; other: number; notificationsOn: number };

// How the college's students use CollegeBox, by each student's most recently used device: Android or iPhone, whether
// iPhone users added it to the Home Screen (needed for notifications), and how many get attendance notifications.
export async function studentPhoneSummary(data: CollegeBoxCollections, institutionId: ObjectId): Promise<StudentPhoneSummary> {
  const [approvedStudents, [counts]] = await Promise.all([
    data.memberships.countDocuments({ institutionId, role: "student", status: "APPROVED" }),
    data.userDevices.aggregate<Omit<StudentPhoneSummary, "approvedStudents">>([
      { $match: { institutionId, role: "student" } },
      { $sort: { lastSeenAt: -1 } },
      { $group: { _id: "$userId", platform: { $first: "$platform" }, installed: { $first: "$installed" }, reachable: { $max: { $cond: [{ $eq: [{ $type: "$push.endpoint" }, "string"] }, 1, 0] } } } },
      { $group: {
        _id: null,
        reported: { $sum: 1 },
        android: { $sum: { $cond: [{ $eq: ["$platform", "android"] }, 1, 0] } },
        iphone: { $sum: { $cond: [{ $eq: ["$platform", "ios"] }, 1, 0] } },
        iphoneNotInstalled: { $sum: { $cond: [{ $and: [{ $eq: ["$platform", "ios"] }, { $not: ["$installed"] }] }, 1, 0] } },
        other: { $sum: { $cond: [{ $in: ["$platform", ["desktop", "other"]] }, 1, 0] } },
        notificationsOn: { $sum: "$reachable" },
      } },
      { $project: { _id: 0 } },
    ]).toArray(),
  ]);
  return { approvedStudents, ...(counts ?? { reported: 0, android: 0, iphone: 0, iphoneNotInstalled: 0, other: 0, notificationsOn: 0 }) };
}
