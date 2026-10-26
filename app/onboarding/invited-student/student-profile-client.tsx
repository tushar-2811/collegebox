"use client";

import { ArrowRight, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function InvitedStudentProfile({ details }: { details: { name: string; email: string; roll: string; enrollment: string | null; labGroup: string | null; college: string; program: string; batch: string; term: string; domain: string; className: string } }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError(null);
    try {
      const response = await fetch("/api/v1/student-onboarding", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget).entries())) });
      const body = await response.json() as { error?: string; redirectTo?: string };
      if (!response.ok) throw new Error(body.error ?? "Profile could not be completed.");
      router.replace(body.redirectTo ?? "/student"); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); setPending(false); }
  }
  return <form className="form-grid" onSubmit={submit}><p className="record-note">Your college filled in these details. If something is wrong, ask your college administrator to correct it before you continue.</p><div className="two-column-fields">{Object.entries({ "Full name": details.name, "Email": details.email, "Roll number": details.roll, ...(details.enrollment ? { "Enrollment number": details.enrollment } : {}), College: details.college, Program: details.program, Batch: details.batch, Semester: details.term, Domain: details.domain, Class: details.className, ...(details.labGroup ? { "Lab group": details.labGroup } : {}) }).map(([label, value], index) => <div className="field" key={label}><label htmlFor={`confirmed-${index}`}>{label}</label><input className="input" id={`confirmed-${index}`} value={value} readOnly /></div>)}<div className="field"><label htmlFor="invitedDOB">Date of birth</label><input className="input" id="invitedDOB" name="dateOfBirth" type="date" max={new Date().toISOString().slice(0, 10)} required /></div><div className="field"><label htmlFor="invitedGender">Gender</label><select className="select" id="invitedGender" name="gender" defaultValue="prefer-not"><option value="prefer-not">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="non-binary">Non-binary</option><option value="self-described">Self-described</option></select></div></div>{error ? <p role="alert" className="form-error">{error}</p> : null}<Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />} Complete student profile</Button></form>;
}