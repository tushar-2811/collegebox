"use client";

import { BookOpen, LoaderCircle } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useTransition } from "react";

// Narrows a class list to one subject. Like the date filter, the choice lives in the URL (?subject=), keeps any
// chosen dates, and goes back to the first page.
export function SubjectFilter({ subjects, value }: { subjects: { id: string; name: string }[]; value: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const id = useId();
  const selected = value && subjects.some((subject) => subject.id === value) ? value : "";

  function choose(next: string) {
    const query = new URLSearchParams(params.toString());
    query.delete("page");
    if (next) query.set("subject", next); else query.delete("subject");
    const search = query.toString();
    startTransition(() => router.push(search ? `${pathname}?${search}` : pathname, { scroll: false }));
  }

  return (
    <div className="subject-filter">
      <label htmlFor={id}><BookOpen size={16} aria-hidden /> Subject</label>
      <select className="select" id={id} value={selected} onChange={(event) => choose(event.target.value)}>
        <option value="">All subjects</option>
        {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
      </select>
      {pending ? <LoaderCircle className="spin" size={16} aria-label="Loading" /> : null}
    </div>
  );
}
