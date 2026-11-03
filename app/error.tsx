"use client";

import { RotateCw } from "lucide-react";
import { useEffect } from "react";
import { reportClientError } from "@/components/error-reporter";
import { Button, ButtonLink } from "@/components/ui/button";

// Shown when a page fails to load or crashes. Server errors were already recorded on the server (they carry a
// digest); a crash in the browser is reported from here.
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    const digest = typeof error === "object" && error !== null && "digest" in error;
    if (!digest) reportClientError(error);
  }, [error]);
  return (
    <main className="legal-page">
      <div className="legal-content page-error">
        <h1>Something went wrong.</h1>
        <p>This page couldn&apos;t load. We&apos;ve been told about it. Try again, or go back to your home screen.</p>
        <div className="page-actions">
          <Button onClick={() => retry()}><RotateCw size={17} /> Try again</Button>
          <ButtonLink href="/" variant="secondary">Go home</ButtonLink>
        </div>
      </div>
    </main>
  );
}
