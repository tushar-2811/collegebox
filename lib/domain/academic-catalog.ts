import { ObjectId } from "mongodb";
import { z } from "zod";
import type { LabGroup, ProgramDomain } from "@/lib/db/models";

const labGroupSchema = z.object({ name: z.string().trim().min(1).max(40), code: z.string().trim().min(1).max(20) });
const classSchema = z.object({ name: z.string().trim().min(1).max(80), code: z.string().trim().min(1).max(30), labGroups: z.array(labGroupSchema).max(12).optional() })
  .refine((classOption) => !classOption.labGroups || new Set(classOption.labGroups.map((group) => group.code.toUpperCase())).size === classOption.labGroups.length, "Lab group codes must be unique within a class.");
const domainSchema = z.object({ name: z.string().trim().min(2).max(120), code: z.string().trim().min(1).max(30), classes: z.array(classSchema).min(1).max(50) });
const programSchema = z.object({
  name: z.string().trim().min(2).max(120), code: z.string().trim().min(1).max(30), legacyNames: z.array(z.string().trim()).default([]), durationYears: z.number().int().min(1).max(10),
  semesters: z.array(z.object({ number: z.number().int().min(1).max(20), name: z.string().trim().min(1).max(80).optional() })).min(1).max(20),
  domains: z.array(domainSchema).min(1).max(30), subjects: z.array(z.object({ name: z.string().trim().min(2).max(160), code: z.string().trim().min(1).max(30) })).min(1).max(500),
  batches: z.array(z.object({ startYear: z.number().int().min(1900).max(2200), activeSemesterNumber: z.number().int().min(1).max(20) })).min(1).max(100),
}).superRefine((program, context) => {
  const expected = program.durationYears * 2;
  const numbers = new Set(program.semesters.map((semester) => semester.number));
  if (program.semesters.length !== expected || numbers.size !== expected || [...numbers].some((number) => number > expected)) context.addIssue({ code: "custom", path: ["semesters"], message: `${program.name} requires distinct semesters 1 through ${expected}.` });
  if (program.batches.some((batch) => !numbers.has(batch.activeSemesterNumber))) context.addIssue({ code: "custom", path: ["batches"], message: "A batch references an unknown semester." });
  if (new Set(program.batches.map((batch) => batch.startYear)).size !== program.batches.length) context.addIssue({ code: "custom", path: ["batches"], message: "Batch start years must be unique." });
  if (new Set(program.domains.map((domain) => domain.code.toUpperCase())).size !== program.domains.length) context.addIssue({ code: "custom", path: ["domains"], message: "Domain codes must be unique." });
  if (program.domains.some((domain) => new Set(domain.classes.map((classOption) => classOption.code.toUpperCase())).size !== domain.classes.length)) context.addIssue({ code: "custom", path: ["domains"], message: "Class codes must be unique within each domain." });
  if (new Set(program.subjects.map((subject) => subject.code.toUpperCase())).size !== program.subjects.length) context.addIssue({ code: "custom", path: ["subjects"], message: "Subject codes must be unique within a program." });
});

export const academicCatalogSchema = z.object({ programs: z.array(programSchema).min(1).max(20) }).superRefine((catalog, context) => {
  if (new Set(catalog.programs.map((program) => program.code.toUpperCase())).size !== catalog.programs.length || new Set(catalog.programs.map((program) => program.name.toLowerCase())).size !== catalog.programs.length) context.addIssue({ code: "custom", path: ["programs"], message: "Program names and codes must be unique." });
});

export const catalogSchema = academicCatalogSchema.safeExtend({ college: z.object({ name: z.string().trim().min(2).max(160), slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), legacySlugs: z.array(z.string().trim()).default([]), timezone: z.string().trim().default("Asia/Kolkata").refine((timezone) => { try { new Intl.DateTimeFormat("en", { timeZone: timezone }); return true; } catch { return false; } }) }) });
export type CollegeCatalog = z.infer<typeof catalogSchema>;

export function mergeDomains(existingDomains: ProgramDomain[], inputDomains: CollegeCatalog["programs"][number]["domains"]): ProgramDomain[] {
  const importedCodes = new Set(inputDomains.map((domain) => domain.code.toUpperCase()));
  return [...inputDomains.map((domain) => {
    const existing = existingDomains.find((candidate) => String(candidate.code).toUpperCase() === domain.code.toUpperCase());
    const existingClasses = existing?.classes ?? [];
    const classCodes = new Set(domain.classes.map((classOption) => classOption.code.toUpperCase()));
    return { _id: existing?._id instanceof ObjectId ? existing._id : new ObjectId(), name: domain.name, normalizedName: domain.name.toLowerCase(), code: domain.code.toUpperCase(), classes: [
      ...domain.classes.map((classOption) => {
        const existingClass = existingClasses.find((candidate) => String(candidate.code).toUpperCase() === classOption.code.toUpperCase());
        const labGroups = mergeLabGroups(existingClass?.labGroups ?? [], classOption.labGroups);
        return { _id: existingClass?._id ?? new ObjectId(), name: classOption.name, normalizedName: classOption.name.toLowerCase(), code: classOption.code.toUpperCase(), ...(labGroups.length ? { labGroups } : {}) };
      }),
      ...existingClasses.filter((classOption) => !classCodes.has(String(classOption.code).toUpperCase())),
    ] };
  }), ...existingDomains.filter((domain) => !importedCodes.has(String(domain.code).toUpperCase()))];
}
// Keeps lab group ids stable by code; groups not in the import are kept so historical sessions still resolve.
export function mergeLabGroups(existing: LabGroup[], imported?: { name: string; code: string }[]): LabGroup[] {
  if (!imported) return existing;
  const codes = new Set(imported.map((group) => group.code.toUpperCase()));
  return [
    ...imported.map((group) => ({ _id: existing.find((candidate) => candidate.code.toUpperCase() === group.code.toUpperCase())?._id ?? new ObjectId(), name: group.name, code: group.code.toUpperCase() })),
    ...existing.filter((group) => !codes.has(group.code.toUpperCase())),
  ];
}
