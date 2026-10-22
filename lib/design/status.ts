import {
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock3,
  History,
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
  REGULARIZATION_PENDING: {
    label: "Regularization pending",
    shortLabel: "Pending",
    tone: "warning",
    icon: Clock3,
  },
  REGULARIZED: {
    label: "Regularized",
    shortLabel: "Regularized",
    tone: "info",
    icon: History,
  },
} as const satisfies Record<AttendanceStatus | "REGULARIZATION_PENDING" | "REGULARIZED", unknown>;

export type ChipStatus = keyof typeof attendanceStatusPresentation;
