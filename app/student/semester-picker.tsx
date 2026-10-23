"use client";

import { useRouter } from "next/navigation";
import type { StudentSemester } from "@/lib/data/student-report";

export function SemesterPicker({ semesters, selectedId }: { semesters: StudentSemester[]; selectedId: string }) {
  const router = useRouter();
  return (
    <div className="field semester-picker">
      <label htmlFor="semester">Semester</label>
      <select className="select" id="semester" value={selectedId} onChange={(event) => router.push(`/student?term=${event.target.value}`)}>
        {semesters.map((semester) => (
          <option key={semester.id} value={semester.id}>{semester.name}{semester.current ? " (current)" : ""}</option>
        ))}
      </select>
    </div>
  );
}
