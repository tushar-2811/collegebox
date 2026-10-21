import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/db/mongodb";
import { isFirebaseAdminConfigured } from "@/lib/env";
import { deploymentProblems } from "@/lib/security/deployment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!isFirebaseAdminConfigured || (process.env.NODE_ENV === "production" && deploymentProblems().length)) throw new Error("Configuration incomplete.");
    await (await getDatabase()).command({ ping: 1 });
    return NextResponse.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}