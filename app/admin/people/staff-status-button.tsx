"use client";

import { LoaderCircle, UserCheck, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";

export function StaffStatusButton({ membershipId, status, name, requestedAction }: { membershipId: string; status: string; name: string; requestedAction?: "approve" | "reject" }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const action = requestedAction ?? (status === "PENDING" ? "approve" : status === "DEACTIVATED" || status === "REJECTED" ? "reactivate" : "deactivate");

  async function updateStatus() {
    const copy = {
      approve: { title: `Approve ${name}?`, message: "They get access to CollegeBox. Check their identity and class against your college roster first.", confirmLabel: "Approve", tone: "primary" as const },
      reject: { title: `Reject ${name}?`, message: "They won't get access. They can be invited again later.", confirmLabel: "Reject", tone: "danger" as const },
      reactivate: { title: `Reactivate ${name}?`, message: "They can sign in again with the same role and details.", confirmLabel: "Reactivate", tone: "primary" as const },
      deactivate: { title: `Deactivate ${name}?`, message: "They can no longer sign in. Their attendance records are kept, and you can reactivate them later.", confirmLabel: "Deactivate", tone: "danger" as const },
    }[action];
    if (!await confirm({ ...copy, message: <p>{copy.message}</p> })) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/staff-memberships/${membershipId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "Staff access could not be updated.");
      router.refresh();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Staff access could not be updated.");
    } finally {
      setPending(false);
    }
  }

  return <div className="table-action"><Button size="icon" variant="ghost" aria-label={`${action} ${name}`} title={`${action} ${name}`} onClick={updateStatus} disabled={pending}>{pending ? <LoaderCircle className="spin" size={17} /> : action === "deactivate" || action === "reject" ? <UserX size={17} /> : <UserCheck size={17} />}</Button>{error ? <span role="alert">{error}</span> : null}</div>;
}
