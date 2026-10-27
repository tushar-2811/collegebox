"use client";

import { CalendarRange, LoaderCircle } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { dayPresets, dayRangeLabel, type DayRange } from "@/lib/domain/date-range";
import { cn } from "@/lib/utils";

// Quick date choices for session lists, plus a custom from–to range. The choice lives in the URL (?from=&to=), so
// it survives refreshes and can be shared; changing it goes back to the first page.
export function DateFilter({ range, today, label = "Filter by date" }: { range: DayRange; today: string; label?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const id = useId();
  const presets = dayPresets(today);
  const active = presets.find((preset) => preset.range.from === range.from && preset.range.to === range.to);
  const [custom, setCustom] = useState(!active);
  const [from, setFrom] = useState(range.from ?? "");
  const [to, setTo] = useState(range.to ?? "");

  function apply(next: DayRange) {
    const query = new URLSearchParams(params.toString());
    query.delete("page");
    if (next.from) query.set("from", next.from); else query.delete("from");
    if (next.to) query.set("to", next.to); else query.delete("to");
    const search = query.toString();
    startTransition(() => router.push(search ? `${pathname}?${search}` : pathname, { scroll: false }));
  }

  return (
    <div className="date-filter" role="group" aria-label={label}>
      <div className="date-filter-chips">
        <CalendarRange size={16} aria-hidden className="date-filter-icon" />
        {presets.map((preset) => (
          <button key={preset.key} type="button" className={cn("filter-chip", active?.key === preset.key && !custom && "active")} aria-pressed={active?.key === preset.key && !custom} onClick={() => { setCustom(false); setFrom(preset.range.from ?? ""); setTo(preset.range.to ?? ""); apply(preset.range); }}>{preset.label}</button>
        ))}
        <button type="button" className={cn("filter-chip", custom && "active")} aria-pressed={custom} aria-expanded={custom} onClick={() => setCustom(!custom)}>{!active ? dayRangeLabel(range) : "Custom"}</button>
        {pending ? <LoaderCircle className="spin" size={16} aria-label="Loading" /> : null}
      </div>
      {custom ? (
        <form className="date-filter-custom" onSubmit={(event) => { event.preventDefault(); apply({ from: from || null, to: to || null }); }}>
          <div className="field"><label htmlFor={`${id}-from`}>From</label><input className="input" id={`${id}-from`} type="date" value={from} max={to || today} onChange={(event) => setFrom(event.target.value)} /></div>
          <div className="field"><label htmlFor={`${id}-to`}>To</label><input className="input" id={`${id}-to`} type="date" value={to} min={from || undefined} max={today} onChange={(event) => setTo(event.target.value)} /></div>
          <Button type="submit" variant="secondary" disabled={pending || (!from && !to)}>Apply</Button>
        </form>
      ) : null}
    </div>
  );
}
