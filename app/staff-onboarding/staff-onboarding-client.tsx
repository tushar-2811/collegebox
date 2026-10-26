"use client";

import { ArrowRight, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";

export function StaffOnboardingClient({
  name,
  email,
  role,
  prefill,
}: {
  name: string;
  email: string;
  role: "teacher" | "admin";
  // Details from the administrator's staff sheet; the employee ID is fixed, the rest can be corrected.
  prefill: { fullName: string; designation: string; employeeId: string; phoneNumber: string } | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const form = new FormData(event.currentTarget);
      const response = await fetch("/api/v1/staff-onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; redirectTo?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "Your staff profile could not be saved.");
      router.push(body?.redirectTo ?? `/${role}`);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Your staff profile could not be saved.");
      setPending(false);
    }
  }

  return <form className="form-grid" onSubmit={submit}>
    <div className="two-column-fields">
      <div className="field"><label htmlFor="fullName">Full name</label><input className="input" id="fullName" name="fullName" defaultValue={prefill?.fullName ?? name} minLength={2} maxLength={100} required /></div>
      <div className="field"><label htmlFor="email">Google email</label><input className="input" id="email" value={email} disabled /></div>
      <div className="field"><label htmlFor="designation">Designation</label><input className="input" id="designation" name="designation" defaultValue={prefill?.designation} placeholder={role === "admin" ? "College administrator" : "Assistant professor"} minLength={2} maxLength={80} required /></div>
      <div className="field"><label htmlFor="employeeId">Employee ID {prefill ? <span className="field-help">Set by your college</span> : <span className="field-help">Optional</span>}</label>{prefill ? <input className="input" id="employeeId" value={prefill.employeeId} readOnly aria-readonly /> : <input className="input" id="employeeId" name="employeeId" maxLength={40} />}</div>
      <div className="field full-field"><label htmlFor="phoneNumber">Phone number {prefill ? null : <span className="field-help">Optional</span>}</label><input className="input" id="phoneNumber" name="phoneNumber" type="tel" inputMode="tel" maxLength={24} placeholder="+91 98765 43210" defaultValue={prefill?.phoneNumber} required={Boolean(prefill)} /></div>
    </div>
    {error ? <div className="info-panel danger" role="alert"><h3>Profile not ready</h3><p>{error}</p></div> : null}
    <Button size="large" type="submit" disabled={pending}>{pending ? <LoaderCircle className="spin" size={18} /> : null} Finish staff setup <ArrowRight size={18} /></Button>
  </form>;
}
