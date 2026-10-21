import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase, withTransaction } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { canSelfEnroll } from "@/lib/domain/access-policy";
import { withApiGuard } from "@/lib/security/api-guard";

const objectIdString = z.string().refine(ObjectId.isValid, "Choose an option from the registered catalog.");

const onboardingSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  dateOfBirth: z.string().date(),
  gender: z.enum(["male", "female", "non-binary", "self-described", "prefer-not"]).optional(),
  rollNumber: z.string().trim().min(2).max(40),
  institutionId: objectIdString,
  programId: objectIdString,
  batchId: objectIdString,
  domainId: objectIdString,
  classId: objectIdString,
});

async function submitOnboarding(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in before completing onboarding." }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Staff profiles are managed by an administrator." }, { status: 403 });
  if (user.onboardingComplete) return NextResponse.json({ error: "This student profile has already completed onboarding." }, { status: 409 });
  if (!canSelfEnroll(user.membershipStatus)) return NextResponse.json({ error: "Your membership is pending or restricted. Contact your college administrator." }, { status: 403 });

  const parsed = onboardingSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose valid profile and academic details.", issues: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  const data = parsed.data;
  const database = await getDatabase();
  const catalog = collections(database);
  const userId = new ObjectId(user.id);
  const institutionId = new ObjectId(data.institutionId);
  const programId = new ObjectId(data.programId);
  const batchId = new ObjectId(data.batchId);
  const domainId = new ObjectId(data.domainId);
  const classId = new ObjectId(data.classId);
  const now = new Date();

  const [institution, program, batch] = await Promise.all([
    catalog.institutions.findOne({ _id: institutionId, status: "ACTIVE", registrationStatus: "APPROVED" }),
    catalog.programs.findOne({ _id: programId, institutionId, status: "ACTIVE", domains: { $elemMatch: { _id: domainId, "classes._id": classId } } }),
    catalog.batches.findOne({ _id: batchId, institutionId, programId, status: "ACTIVE" }),
  ]);

  if (!institution) return NextResponse.json({ error: "That college is not registered or is not accepting student onboarding." }, { status: 400 });
  if (!program) return NextResponse.json({ error: "Choose a course offered by the selected college." }, { status: 400 });
  if (!batch) return NextResponse.json({ error: "Choose an active batch for the selected course." }, { status: 400 });
  const domain = program.domains.find((candidate) => candidate._id.equals(domainId));
  const classOption = domain?.classes.find((candidate) => candidate._id.equals(classId));
  if (!domain) return NextResponse.json({ error: "Choose a domain offered by the selected course." }, { status: 400 });
  if (!classOption) return NextResponse.json({ error: "Choose a class that exists in the selected domain." }, { status: 400 });
  if (batch.endYear - batch.startYear !== program.durationYears) return NextResponse.json({ error: "The selected batch does not match this course duration." }, { status: 409 });
  const termId = batch.activeTermId instanceof ObjectId ? batch.activeTermId : null;
  const term = termId ? await catalog.academicTerms.findOne({ _id: termId, institutionId, programId, status: "ACTIVE" }) : null;
  if (!term || !termId) return NextResponse.json({ error: "The selected batch does not have a valid active semester. Ask your college administrator to update it." }, { status: 409 });

  const duplicateRoll = await catalog.memberships.findOne({
    institutionId,
    "studentProfile.normalizedRollNumber": data.rollNumber.toLowerCase(),
    userId: { $ne: userId },
  });
  if (duplicateRoll) return NextResponse.json({ error: "That roll number is already registered at this college." }, { status: 409 });

  await withTransaction(async (transactionDatabase, session) => {
    const transactionCollections = collections(transactionDatabase);
    await transactionCollections.memberships.insertOne(
      { institutionId, userId,
          role: "student",
          status: "PENDING",
          studentProfile: {
            fullName: data.fullName,
            dateOfBirth: new Date(`${data.dateOfBirth}T00:00:00.000Z`),
            gender: data.gender ?? null,
            rollNumber: data.rollNumber,
            normalizedRollNumber: data.rollNumber.toLowerCase(),
            programId,
            batchId,
            domainId,
            classId,
            termId,
          },
          updatedAt: now,
          createdAt: now,
      },
      { session },
    );
    await transactionCollections.studentEnrollments.updateOne(
      { institutionId, userId, termId },
      { $set: { programId, batchId, domainId, classId, status: "PENDING", updatedAt: now }, $setOnInsert: { createdAt: now } },
      { upsert: true, session },
    );
    await transactionCollections.users.updateOne(
      { _id: userId, status: "ACTIVE" },
      { $set: { displayName: data.fullName, activeInstitutionId: institutionId, updatedAt: now } },
      { session },
    );
    await transactionCollections.auditEvents.insertOne(
      { institutionId, actorId: userId, action: "STUDENT_ONBOARDING_SUBMITTED", resourceType: "user", resourceId: userId, after: { status: "PENDING", programId, batchId, domainId, classId, termId }, createdAt: now },
      { session },
    );
    return true;
  });

  return NextResponse.json({ ok: true, redirectTo: "/onboarding" });
}

export const POST = withApiGuard(submitOnboarding, { limit: 10 });
