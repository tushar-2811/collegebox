"use client";

import { LoaderCircle } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

// Submit button for <Form> (next/form) search forms: shows a spinner while the new results load.
export function PendingSubmitButton({ children, pendingLabel = "Loading…", ...props }: ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
      {pending ? <><LoaderCircle className="spin" size={17} /> {pendingLabel}</> : children}
    </Button>
  );
}

function LinkSpinner() {
  const { pending } = useLinkStatus();
  return pending ? <LoaderCircle aria-hidden="true" className="spin" size={14} /> : null;
}

// A link that shows a small spinner while its destination is still loading.
export function PendingLink({ children, ...props }: ComponentProps<typeof Link> & { children: ReactNode }) {
  return <Link {...props}>{children}<LinkSpinner /></Link>;
}
