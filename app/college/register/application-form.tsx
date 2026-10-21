"use client";

import { ArrowRight, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function CollegeApplicationForm({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError(null);
    try {
      const response = await fetch("/api/v1/institution-applications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget).entries())) });
      const body = await response.json() as { error?: string; redirectTo?: string };
      if (!response.ok) throw new Error(body.error ?? "Application could not be submitted.");
      router.replace(body.redirectTo ?? "/college/register"); router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); setPending(false); }
  }
  return <form className="form-grid" onSubmit={submit}><div className="field"><label htmlFor="collegeName">Official college name</label><input id="collegeName" name="collegeName" className="input" minLength={3} maxLength={160} required /></div><div className="field"><label htmlFor="collegeWebsite">Official website</label><input id="collegeWebsite" name="website" className="input" type="url" required /></div><div className="two-column-fields"><div className="field"><label htmlFor="collegeContact">Representative name</label><input id="collegeContact" name="contactName" className="input" defaultValue={name} minLength={2} maxLength={100} required /></div><div className="field"><label htmlFor="collegeEmail">Verified Google email</label><input id="collegeEmail" className="input" value={email} readOnly /></div><div className="field"><label htmlFor="collegePhone">Contact phone</label><input id="collegePhone" name="contactPhone" className="input" type="tel" maxLength={24} required /></div></div><div className="field"><label htmlFor="collegeAddress">College address</label><textarea id="collegeAddress" name="address" className="input" minLength={10} maxLength={400} required /></div>{error ? <p className="form-error" role="alert">{error}</p> : null}<Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />} Submit for verification</Button></form>;
}