import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { CorrectionError, decideCorrection } from "@/lib/data/profile-corrections";
import { correctionDecisionSchema } from "@/lib/domain/profile-corrections";
import { withApiGuard } from "@/lib/security/api-guard";

// A college admin approves (applies or marks done) or declines a student's correction request.
async function decide(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || !user.onboardingComplete) return NextResponse.json({ error: "Only a college admin can review corrections." }, { status: 403 });
  const parsed = correctionDecisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose approve or decline." }, { status: 400 });
  try {
    const status = await decideCorrection(user, (await params).id, parsed.data.action, parsed.data.note);
    return NextResponse.json({ status });
  } catch (error) {
    if (error instanceof CorrectionError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export const PATCH = withApiGuard(decide, { limit: 60, recentAdmin: true, maxBodyBytes: 2048 });
