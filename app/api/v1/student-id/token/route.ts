import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getStudentIdCard, issueStudentIdToken } from "@/lib/data/student-id";
import { withApiGuard } from "@/lib/security/api-guard";

// A fresh, short-lived token for the signed-in student's own ID card QR. The card asks for one every minute.
async function issueToken() {
  const user = await getCurrentUser();
  if (!user || user.role !== "student") return NextResponse.json({ error: "Only students have an ID card." }, { status: 403 });
  const card = await getStudentIdCard(user);
  if (!card) return NextResponse.json({ error: "Your student profile isn't ready yet." }, { status: 404 });
  const issued = issueStudentIdToken(card);
  if (!issued) return NextResponse.json({ error: "ID verification isn't set up yet." }, { status: 503 });
  return NextResponse.json(issued, { headers: { "cache-control": "no-store" } });
}

export const GET = withApiGuard(issueToken, { limit: 20 });
