import { MongoServerError, ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { issueCollegeInvite } from "@/lib/auth/staff-invites";
import { withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { academicCatalogSchema } from "@/lib/domain/academic-catalog";
import { withApiGuard } from "@/lib/security/api-guard";

const createCollegeSchema = z.object({
  name: z.string().trim().min(3).max(160),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
  timezone: z.string().trim().min(1).max(80).refine((timezone) => {
    try { new Intl.DateTimeFormat("en", { timeZone: timezone }); return true; }
    catch { return false; }
  }, "Choose a valid IANA timezone."),
  firstAdminEmail: z.email().trim().toLowerCase(),
  catalog: academicCatalogSchema,
});

class CollegeProvisioningError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "CollegeProvisioningError";
  }
}

async function createCollege(request: Request) {
  const operator = await getCurrentUser();
  if (!operator?.isPlatformOperator) return NextResponse.json({ error: "CollegeBox operator access is required." }, { status: 403 });

  const parsed = createCollegeSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter valid college and catalog details." }, { status: 400 });

  const actorId = new ObjectId(operator.id);
  const appOrigin = new URL(request.url).origin;
  const input = parsed.data;

  try {
    const created = await withTransaction(async (database, session) => {
      const data = collections(database);
      const activeOperator = await data.platformOperators.findOne({ userId: actorId, status: "ACTIVE" }, { session });
      if (!activeOperator) throw new CollegeProvisioningError("Operator access is no longer active. Sign in again and retry.", 403);

      const existing = await data.institutions.findOne({ slug: input.slug }, { session });
      if (existing) throw new CollegeProvisioningError("That college URL is already in use. Choose a different slug.", 409);

      const now = new Date();
      const institutionId = new ObjectId();
      await data.institutions.insertOne({
        _id: institutionId,
        name: input.name,
        slug: input.slug,
        timezone: input.timezone,
        registrationStatus: "APPROVED",
        status: "ACTIVE",
        createdByUserId: actorId,
        createdAt: now,
        updatedAt: now,
      }, { session });

      let batchCount = 0;
      let subjectCount = 0;
      let termCount = 0;
      for (const programInput of input.catalog.programs) {
        const programId = new ObjectId();
        const domains = programInput.domains.map((domain) => ({
          _id: new ObjectId(),
          name: domain.name,
          normalizedName: domain.name.toLowerCase(),
          code: domain.code.toUpperCase(),
          classes: domain.classes.map((classOption) => ({
            _id: new ObjectId(),
            name: classOption.name,
            normalizedName: classOption.name.toLowerCase(),
            code: classOption.code.toUpperCase(),
          })),
        }));

        await data.programs.insertOne({
          _id: programId,
          institutionId,
          name: programInput.name,
          normalizedName: programInput.name.toLowerCase(),
          code: programInput.code.toUpperCase(),
          durationYears: programInput.durationYears,
          domains,
          status: "ACTIVE",
          createdAt: now,
          updatedAt: now,
        }, { session });

        const termIds = new Map<number, ObjectId>();
        const terms = programInput.semesters.map((semester) => {
          const termId = new ObjectId();
          const name = semester.name ?? `Semester ${semester.number}`;
          termIds.set(semester.number, termId);
          return { _id: termId, institutionId, programId, sequenceNumber: semester.number, name, normalizedName: name.toLowerCase(), status: "ACTIVE" as const, createdAt: now, updatedAt: now };
        });
        await data.academicTerms.insertMany(terms, { session });
        termCount += terms.length;

        const subjects = programInput.subjects.map((subject) => ({
          institutionId,
          programId,
          code: subject.code.toUpperCase(),
          name: subject.name,
          status: "ACTIVE" as const,
          createdAt: now,
          updatedAt: now,
        }));
        if (subjects.length) await data.subjects.insertMany(subjects, { session });
        subjectCount += subjects.length;

        const batches = programInput.batches.map((batch) => {
          const endYear = batch.startYear + programInput.durationYears;
          const activeTermId = termIds.get(batch.activeSemesterNumber);
          if (!activeTermId) throw new CollegeProvisioningError(`${programInput.name} has a batch assigned to an unknown semester.`, 400);
          return { institutionId, programId, label: `${batch.startYear}-${endYear}`, startYear: batch.startYear, endYear, activeTermId, status: "ACTIVE" as const, createdAt: now, updatedAt: now };
        });
        if (batches.length) await data.batches.insertMany(batches, { session });
        batchCount += batches.length;
      }

      const invitation = await issueCollegeInvite(database, session, {
        institutionId,
        collegeName: input.name,
        email: input.firstAdminEmail,
        role: "admin",
        actorId,
        sendEmail: false,
        appOrigin,
      });
      await data.auditEvents.insertOne({
        institutionId,
        actorId,
        action: "INSTITUTION_CREATED_BY_OPERATOR",
        resourceType: "institution",
        resourceId: institutionId,
        after: { slug: input.slug, programs: input.catalog.programs.length, batches: batchCount, terms: termCount, subjects: subjectCount, firstAdminInviteId: new ObjectId(invitation.id) },
        createdAt: now,
      }, { session });

      return { institutionId: institutionId.toString(), name: input.name, slug: input.slug, programs: input.catalog.programs.length, batches: batchCount, terms: termCount, subjects: subjectCount, invitation };
    });

    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (error) {
    if (error instanceof CollegeProvisioningError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof MongoServerError && error.code === 11000) return NextResponse.json({ error: "A college or catalog entry with those identifiers already exists. Check the slug and catalog codes." }, { status: 409 });
    throw error;
  }
}

export const POST = withApiGuard(createCollege, { limit: 5, recentAdmin: true });
