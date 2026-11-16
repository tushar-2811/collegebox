import { z } from "zod";

// What a student can ask their college to correct. Name, roll number and enrollment number are applied the moment an
// admin approves; class, course, semester and anything else touch academic placement and attendance, so the admin
// fixes them with the college setup tools and then marks the request done.

export const CORRECTION_FIELDS = {
  fullName: { label: "Full name", applies: true, min: 2, max: 100 },
  rollNumber: { label: "Roll number", applies: true, min: 1, max: 40 },
  enrollmentNumber: { label: "Enrollment number", applies: true, min: 2, max: 40 },
  class: { label: "Class or section", applies: false, min: 1, max: 100 },
  course: { label: "Course or domain", applies: false, min: 1, max: 100 },
  semester: { label: "Semester", applies: false, min: 1, max: 100 },
  other: { label: "Something else", applies: false, min: 3, max: 200 },
} as const;

export type CorrectionField = keyof typeof CORRECTION_FIELDS;
export const CORRECTION_FIELD_KEYS = Object.keys(CORRECTION_FIELDS) as [CorrectionField, ...CorrectionField[]];
export type CorrectionStatus = "PENDING" | "APPLIED" | "RESOLVED" | "DECLINED";

// A student can have only a few requests waiting at once, so the admin's list stays manageable.
export const MAX_PENDING_CORRECTIONS = 5;

export const correctionRequestSchema = z.object({
  field: z.enum(CORRECTION_FIELD_KEYS),
  value: z.string().trim(),
  note: z.string().trim().max(300).optional().transform((note) => note || null),
}).superRefine((input, context) => {
  const rule = CORRECTION_FIELDS[input.field];
  if (input.value.length < rule.min || input.value.length > rule.max) context.addIssue({ code: "custom", path: ["value"], message: `${rule.label} must be ${rule.min}–${rule.max} characters.` });
});

export const correctionDecisionSchema = z.object({
  action: z.enum(["approve", "decline"]),
  note: z.string().trim().max(300).optional().transform((note) => note || null),
});

export const correctionStatusLabel: Record<CorrectionStatus, string> = {
  PENDING: "Waiting for admin",
  APPLIED: "Corrected",
  RESOLVED: "Done",
  DECLINED: "Not changed",
};
