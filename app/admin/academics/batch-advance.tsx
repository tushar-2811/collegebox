"use client";

import { ArrowRight, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function BatchAdvance({ id, label, current, next }: { id: string; label: string; current: string; next: { id: string; name: string } | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function advance() {
    if (!next || !window.confirm(`Advance ${label} to ${next.name}? All current student placements will move forward; historical attendance will remain unchanged.`)) return;
    setPending(true); setError(null);
    try {
      const response = await fetch(`/api/v1/batches/${id}/advance`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ termId: next.id }) });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Batch could not be advanced.");
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Connection lost."); }
    finally { setPending(false); }
  }
  return <div className="record-row"><div><strong>{label}</strong><p>{current}</p>{error ? <p role="alert" className="form-error">{error}</p> : null}</div>{next ? <Button variant="secondary" disabled={pending} onClick={advance}>{pending ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />} Advance to {next.name}</Button> : <span>Final semester</span>}</div>;
}