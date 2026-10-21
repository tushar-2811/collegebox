import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { acceptStaffInvite, StaffInviteError } from "@/lib/auth/staff-invites";
import { getDatabase } from "@/lib/db/mongodb";
import { withApiGuard } from "@/lib/security/api-guard";

const bodySchema = z.object({ token: z.string().min(1) });

async function acceptInvite(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in with Google to accept this invitation." }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "This invitation link is invalid." }, { status: 400 });

  try {
    const accepted = await acceptStaffInvite({
      database: await getDatabase(),
      token: parsed.data.token,
      userId: new ObjectId(user.id),
      email: user.email,
    });
    return NextResponse.json({ ok: true, redirectTo: accepted.invite.role === "student" ? "/onboarding/invited-student" : "/staff-onboarding" });
  } catch (error) {
    if (error instanceof StaffInviteError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "The invitation could not be accepted." }, { status: 500 });
  }
}

export const POST = withApiGuard(acceptInvite, { limit: 10 });
