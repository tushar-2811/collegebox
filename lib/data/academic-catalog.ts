import "server-only";

import { ObjectId } from "mongodb";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";

export type CatalogOption = {
  id: string;
  label: string;
};

export type BatchOption = CatalogOption & {
  startYear: number;
  endYear: number;
  activeSemester: CatalogOption;
};

export type ProgramOption = CatalogOption & {
  durationYears: number;
};

export type DomainOption = CatalogOption & {
  code: string;
};

function escapedSearch(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function getRegisteredInstitutions(search = ""): Promise<CatalogOption[]> {
  const database = await getDatabase();
  const { institutions: institutionCollection } = collections(database);
  const query = search.trim().slice(0, 80);
  const nameFilter = query ? { name: { $regex: escapedSearch(query), $options: "i" } } : {};
  const institutions = await institutionCollection
    .find({ status: "ACTIVE", registrationStatus: "APPROVED", ...nameFilter }, { projection: { name: 1 } })
    .sort({ name: 1 })
    .limit(100)
    .toArray();
  return institutions.map((institution) => ({ id: institution._id.toString(), label: String(institution.name) }));
}

export async function isRegisteredInstitution(institutionId: ObjectId) {
  const database = await getDatabase();
  return Boolean(await collections(database).institutions.findOne(
    { _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" },
    { projection: { _id: 1 } },
  ));
}

export async function getInstitutionPrograms(institutionId: ObjectId): Promise<ProgramOption[]> {
  const database = await getDatabase();
  const programs = await collections(database).programs
    .find({ institutionId, status: "ACTIVE" }, { projection: { name: 1, code: 1, durationYears: 1 } })
    .sort({ name: 1 })
    .toArray();
  return programs.map((program) => ({ id: program._id.toString(), label: [program.code, program.name].filter(Boolean).join(" · "), durationYears: program.durationYears }));
}

export async function getProgramDomains(institutionId: ObjectId, programId: ObjectId): Promise<DomainOption[]> {
  const database = await getDatabase();
  const program = await collections(database).programs.findOne({ _id: programId, institutionId, status: "ACTIVE" });
  if (!program) return [];
  return program.domains.map((domain) => ({ id: domain._id.toString(), label: [domain.code, domain.name].filter(Boolean).join(" · "), code: domain.code }));
}

export async function getDomainClasses(institutionId: ObjectId, programId: ObjectId, domainId: ObjectId): Promise<CatalogOption[]> {
  const database = await getDatabase();
  const program = await collections(database).programs.findOne({ _id: programId, institutionId, status: "ACTIVE", "domains._id": domainId });
  const domain = program?.domains.find((candidate) => candidate._id.equals(domainId));
  return domain?.classes.map((classOption) => ({ id: classOption._id.toString(), label: classOption.name })) ?? [];
}

export async function getProgramBatches(institutionId: ObjectId, programId: ObjectId): Promise<BatchOption[]> {
  const database = await getDatabase();
  const catalog = collections(database);
  const batches = await catalog.batches
    .find({ institutionId, programId, status: "ACTIVE" }, { projection: { label: 1, startYear: 1, endYear: 1, activeTermId: 1 } })
    .sort({ startYear: -1 })
    .toArray();
  const termIds = batches.map((batch) => batch.activeTermId).filter((value): value is ObjectId => value instanceof ObjectId);
  const terms = termIds.length ? await catalog.academicTerms
    .find({ _id: { $in: termIds }, institutionId, programId, status: "ACTIVE" }, { projection: { name: 1 } })
    .toArray() : [];
  const termMap = new Map(terms.map((term) => [term._id.toString(), term]));
  return batches.flatMap((batch) => {
    const term = termMap.get(batch.activeTermId?.toString());
    if (!term) return [];
    return [{
      id: batch._id.toString(),
      label: String(batch.label || `${batch.startYear}–${batch.endYear}`),
      startYear: Number(batch.startYear),
      endYear: Number(batch.endYear),
      activeSemester: { id: term._id.toString(), label: String(term.name) },
    }];
  });
}
