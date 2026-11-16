import type { Metadata } from "next";
import { verifyStudentId } from "@/lib/data/student-id";
import { VerifyView } from "./verify-view";

export const metadata: Metadata = { title: "Student ID check", robots: { index: false, follow: false } };

// What a guard, librarian or invigilator sees after scanning a student's ID card QR. No sign-in needed. It shows only
// what a printed college ID shows, and only while the QR is fresh (it changes every minute on the student's phone).
export default async function VerifyStudentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await verifyStudentId(decodeURIComponent(token));
  // A server page renders once per request, so this is simply the time of the check.
  // eslint-disable-next-line react-hooks/purity
  return <VerifyView result={result} checkedAt={Date.now()} />;
}
