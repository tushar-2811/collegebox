import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { withApiGuard } from "@/lib/security/api-guard";
import { waitlistOpenTo } from "@/lib/student-money/config";
import { getStudentMoneyConfig, studentAudience } from "@/lib/student-money/load";

const bodySchema = z.object({ action: z.literal("join") });

// Joins the first-credit-line waitlist. The same config rules that decide who sees the banner decide who may join, so
// a hidden banner can't be joined by calling this directly. There's no way to leave from the app: a student who
// changes their mind asks support, who mark the row LEFT (see docs/STUDENT_MONEY_CONFIG.md).
async function joinWaitlist(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unknown request." }, { status: 400 });
  const user = await getCurrentUser();
  if (!user?.activeInstitutionId || user.role !== "student") return NextResponse.json({ error: "Only students can join the waitlist." }, { status: 403 });

  const waitlist = collections(await getDatabase()).creditWaitlist;
  const userId = new ObjectId(user.id);
  const now = new Date();

  // Joining twice keeps the first sign-up and the consent agreed to then.
  if ((await waitlist.findOne({ userId }, { projection: { status: 1 } }))?.status === "JOINED") return NextResponse.json({ joined: true });

  const config = (await getStudentMoneyConfig()).creditWaitlist;
  if (!waitlistOpenTo(config, await studentAudience(user), now)) return NextResponse.json({ error: "The waitlist isn't open to you right now." }, { status: 403 });
  await waitlist.updateOne(
    { userId },
    {
      $set: { institutionId: new ObjectId(user.activeInstitutionId), status: "JOINED", consentVersion: config.consentVersion, consentText: config.page.join.consent, joinedAt: now, leftAt: null, updatedAt: now },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
  return NextResponse.json({ joined: true });
}

export const POST = withApiGuard(joinWaitlist, { limit: 10, maxBodyBytes: 256 });
