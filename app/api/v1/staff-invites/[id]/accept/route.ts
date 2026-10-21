import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/mongodb";
import { acceptStaffInvite, StaffInviteError } from "@/lib/auth/staff-invites";
import { withApiGuard } from "@/lib/security/api-guard";

async function accept(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to accept your invitation." }, { status: 401 });
  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Invalid invitation." }, { status: 400 });
  try {
    const result = await acceptStaffInvite({ database: await getDatabase(), inviteId: new ObjectId(id), userId: new ObjectId(user.id), email: user.email });
    return NextResponse.json({ ok: true, redirectTo: result.invite.role === "student" ? "/onboarding/invited-student" : "/staff-onboarding" });
  } catch (error) { if (error instanceof StaffInviteError) return NextResponse.json({ error: error.message }, { status: error.status }); throw error; }
}

export const POST = withApiGuard(accept, { limit: 10 });