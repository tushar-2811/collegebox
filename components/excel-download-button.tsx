"use client";

import { FileSpreadsheet, LoaderCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

// Downloads an Excel file from an API route. A plain download link turns any server error into the browser's
// "File wasn't available on site", so this fetches first and shows the server's message when there is no file.
export function ExcelDownloadButton({ href, children, fallbackName = "collegebox-report.xlsx" }: { href: string; children: ReactNode; fallbackName?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(href, { credentials: "same-origin" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "The Excel file could not be created. Try again.");
      }
      const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? fallbackName;
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (failure) {
      setError(failure instanceof Error && failure.message !== "Failed to fetch" ? failure.message : "Connection lost. Check your internet and try again.");
    } finally {
      setPending(false);
    }
  }

  return <div className="download-control">
    <Button type="button" variant="secondary" onClick={() => void download()} disabled={pending} aria-busy={pending}>{pending ? <LoaderCircle className="spin" size={18} /> : <FileSpreadsheet size={18} />} {pending ? "Preparing Excel…" : children}</Button>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
  </div>;
}
