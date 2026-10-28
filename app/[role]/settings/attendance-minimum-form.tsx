"use client";

import { LoaderCircle, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";

// Administrators set the college's attendance minimum. Students see how many classes they can miss against it.
export function AttendanceMinimumForm({ initial }: { initial: number }) {
  const router = useRouter();
  const toast = useToast();
  const [value, setValue] = useState(String(initial));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const number = Number(value);
  const valid = Number.isInteger(number) && number >= 1 && number <= 100;

  async function save() {
    if (!valid || saving) return;
    setSaving(true); setError(null);
    try {
      const response = await fetch("/api/v1/institution-settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ minimumAttendancePercent: number }) });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "The minimum could not be saved.");
      toast.show(`Attendance minimum set to ${number}%.`);
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setSaving(false); }
  }

  return (
    <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="field">
        <label htmlFor="minimumAttendance">Minimum attendance (%)</label>
        <div className="inline-field">
          <input className="input" id="minimumAttendance" type="number" inputMode="numeric" min={1} max={100} step={1} value={value} onChange={(event) => setValue(event.target.value)} required />
          <Button type="submit" variant="secondary" disabled={!valid || saving || number === initial}>{saving ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />} Save</Button>
        </div>
        <span className="field-hint">Students below this see a warning, and each subject shows how many more classes they can miss or must attend.</span>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </form>
  );
}
