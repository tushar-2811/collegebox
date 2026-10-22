import { ObjectId } from "mongodb";
import { z } from "zod";

export const exportAttendanceStatuses = ["NOT_MARKED", "PRESENT_VERIFIED", "PRESENT_UNVERIFIED", "PRESENT_MANUAL", "ABSENT"] as const;

export type AttendanceExportFilters = {
  sessionId?: string;
  programId?: string;
  batchId?: string;
  termId?: string;
  classId?: string;
  subjectId?: string;
  from?: string;
  to?: string;
  status?: (typeof exportAttendanceStatuses)[number];
  student?: string;
};

export type AttendanceExportOption = { id: string; label: string };
export type AttendanceExportOptions = {
  programs: AttendanceExportOption[];
  batches: AttendanceExportOption[];
  terms: AttendanceExportOption[];
  classes: AttendanceExportOption[];
  subjects: AttendanceExportOption[];
};

const optionalObjectId = z.string().refine(ObjectId.isValid, "Choose a valid report filter.").optional();
const filterSchema = z.object({
  sessionId: optionalObjectId,
  programId: optionalObjectId,
  batchId: optionalObjectId,
  termId: optionalObjectId,
  classId: optionalObjectId,
  subjectId: optionalObjectId,
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  status: z.enum(exportAttendanceStatuses).optional(),
  student: z.string().trim().max(100).optional().transform((value) => value || undefined),
}).refine((filters) => !filters.from || !filters.to || filters.from <= filters.to, { message: "The start date must be before the end date." });

type SearchValue = string | string[] | undefined;

function first(value: SearchValue) {
  return Array.isArray(value) ? value[0] : value;
}

export function parseAttendanceExportFilters(input: URLSearchParams | Record<string, SearchValue>) {
  const get = (key: string) => input instanceof URLSearchParams ? input.get(key) || undefined : first(input[key]);
  return filterSchema.safeParse({
    sessionId: get("sessionId"),
    programId: get("programId"),
    batchId: get("batchId"),
    termId: get("termId"),
    classId: get("classId"),
    subjectId: get("subjectId"),
    from: get("from"),
    to: get("to"),
    status: get("status"),
    student: get("student"),
  });
}
