"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { LoadingOverlay } from "@/components/loading-overlay";
import { Button } from "@/components/ui/button";

// Submit button for <Form> (next/form) search forms: shows the updating overlay while the new results load.
export function PendingSubmitButton({ children, pendingLabel = "Loading…", ...props }: ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <>
      <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>{children}</Button>
      <LoadingOverlay show={pending} label={pendingLabel} />
    </>
  );
}

function LinkOverlay() {
  const { pending } = useLinkStatus();
  return <LoadingOverlay show={pending} label="Loading…" />;
}

// A link (such as a tab) that shows the updating overlay while its destination is still loading.
export function PendingLink({ children, ...props }: ComponentProps<typeof Link> & { children: ReactNode }) {
  return <Link {...props}>{children}<LinkOverlay /></Link>;
}
