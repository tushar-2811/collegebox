import {
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock3,
  TriangleAlert,
  UserCheck,
} from "lucide-react";
import type { AttendanceStatus } from "@/lib/domain/types";

export const attendanceStatusPresentation = {
  NOT_MARKED: {
    label: "Not marked",
    shortLabel: "Not marked",
    tone: "neutral",
    icon: CircleDashed,
  },
  PRESENT_VERIFIED: {
    label: "Verified present",
    shortLabel: "Verified",
    tone: "success",
    icon: CircleCheck,
  },
  PRESENT_UNVERIFIED: {
    label: "Needs review",
    shortLabel: "Needs review",
    tone: "warning",
    icon: TriangleAlert,
  },
  PRESENT_MANUAL: {
    label: "Manually verified",
    shortLabel: "Manual",
    tone: "info",
    icon: UserCheck,
  },
  ABSENT: {
    label: "Absent",
    shortLabel: "Absent",
    tone: "danger",
    icon: CircleX,
  },
  PENDING_CORRECTION: {
    label: "Correction pending",
    shortLabel: "Pending",
    tone: "info",
    icon: Clock3,
  },
} as const satisfies Record<AttendanceStatus | "PENDING_CORRECTION", unknown>;
