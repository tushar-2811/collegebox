import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getDomainClasses,
  getInstitutionPrograms,
  getProgramDomains,
  getProgramBatches,
  getRegisteredInstitutions,
  isRegisteredInstitution,
} from "@/lib/data/academic-catalog";

const resourceSchema = z.enum(["institutions", "programs", "domains", "batches", "classes"]);

function objectId(value: string | null) {
  return value && ObjectId.isValid(value) ? new ObjectId(value) : null;
}

function response(options: Awaited<ReturnType<typeof getRegisteredInstitutions>>) {
  return NextResponse.json({ options }, { headers: { "cache-control": "private, no-store" } });
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to view the academic catalog." }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Student onboarding options are not available for this role." }, { status: 403 });

  const searchParams = new URL(request.url).searchParams;
  const parsedResource = resourceSchema.safeParse(searchParams.get("resource"));
  if (!parsedResource.success) return NextResponse.json({ error: "Choose a valid catalog resource." }, { status: 400 });

  if (parsedResource.data === "institutions") {
    return response(await getRegisteredInstitutions(searchParams.get("q") ?? ""));
  }

  const institutionId = objectId(searchParams.get("institutionId"));
  if (!institutionId) return NextResponse.json({ error: "Choose a registered college first." }, { status: 400 });
  if (!await isRegisteredInstitution(institutionId)) return NextResponse.json({ error: "That college is not registered or active." }, { status: 404 });

  if (parsedResource.data === "programs") return response(await getInstitutionPrograms(institutionId));

  const programId = objectId(searchParams.get("programId"));
  if (parsedResource.data === "batches") {
    if (!programId) return NextResponse.json({ error: "Choose a course first." }, { status: 400 });
    return NextResponse.json({ options: await getProgramBatches(institutionId, programId) }, { headers: { "cache-control": "private, no-store" } });
  }

  if (!programId) return NextResponse.json({ error: "Choose a course first." }, { status: 400 });
  if (parsedResource.data === "domains") return response(await getProgramDomains(institutionId, programId));

  const domainId = objectId(searchParams.get("domainId"));
  if (!domainId) return NextResponse.json({ error: "Choose a domain first." }, { status: 400 });
  return response(await getDomainClasses(institutionId, programId, domainId));
}
