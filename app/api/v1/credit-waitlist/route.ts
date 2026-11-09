import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { collections } from "@/lib/db/models";
import { withApiGuard } from "@/lib/security/api-guard";
import { waitlistOpenTo } from "@/lib/student-money/config";
import { getStudentMoneyConfig, studentAudience } from "@/lib/student-money/load";

const bodySchema = z.object({ action: z.enum(["join", "leave"]) });

// Joins or leaves the first-credit-line waitlist. The same config rules that decide who sees the card decide who may
// join, so a hidden card can't be joined by calling this directly. Leaving is always allowed.
async function updateWaitlist(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose join or leave." }, { status: 400 });
  const user = await getCurrentUser();
  if (!user?.activeInstitutionId || user.role !== "student") return NextResponse.json({ error: "Only students can join the waitlist." }, { status: 403 });

  const waitlist = collections(await getDatabase()).creditWaitlist;
  const userId = new ObjectId(user.id);
  const now = new Date();

  if (parsed.data.action === "leave") {
    await waitlist.updateOne({ userId, status: "JOINED" }, { $set: { status: "LEFT", leftAt: now, updatedAt: now } });
    return NextResponse.json({ joined: false });
  }

  const config = (await getStudentMoneyConfig()).creditWaitlist;
  if (!waitlistOpenTo(config, await studentAudience(user), now)) return NextResponse.json({ error: "The waitlist isn't open to you right now." }, { status: 403 });
  await waitlist.updateOne(
    { userId },
    {
      $set: { institutionId: new ObjectId(user.activeInstitutionId), status: "JOINED", consentVersion: config.consentVersion, consentText: config.copy.consent, joinedAt: now, leftAt: null, updatedAt: now },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
  return NextResponse.json({ joined: true });
}

export const POST = withApiGuard(updateWaitlist, { limit: 10, maxBodyBytes: 256 });
