"use client";

import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { StudentSemester } from "@/lib/data/student-report";

export function SemesterPicker({ semesters, selectedId }: { semesters: StudentSemester[]; selectedId: string }) {
  const router = useRouter();
  // Changing ?term= re-renders the same page, so no route loading screen appears; show our own pending state.
  const [pending, startTransition] = useTransition();
  return (
    <div className="field semester-picker" aria-busy={pending}>
      <label htmlFor="semester">Semester</label>
      <select className="select" id="semester" value={selectedId} disabled={pending} onChange={(event) => { const term = event.target.value; startTransition(() => router.push(`/student?term=${term}`)); }}>
        {semesters.map((semester) => (
          <option key={semester.id} value={semester.id}>{semester.name}{semester.current ? " (current)" : ""}</option>
        ))}
      </select>
      {pending ? <span className="pending-label" role="status"><LoaderCircle className="spin" size={14} /> Updating…</span> : null}
    </div>
  );
}
