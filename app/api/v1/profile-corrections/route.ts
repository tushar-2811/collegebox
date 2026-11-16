import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { CorrectionError, createCorrection } from "@/lib/data/profile-corrections";
import { correctionRequestSchema } from "@/lib/domain/profile-corrections";
import { withApiGuard } from "@/lib/security/api-guard";

// A student asks their college admin to correct one of their details.
async function requestCorrection(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const parsed = correctionRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the details and try again." }, { status: 400 });
  try {
    const id = await createCorrection(user, parsed.data);
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    if (error instanceof CorrectionError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}

export const POST = withApiGuard(requestCorrection, { limit: 10, maxBodyBytes: 2048 });
