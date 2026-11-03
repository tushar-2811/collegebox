"use client";

import { useEffect } from "react";

// At most this many reports per page load, so a looping error can't flood the server.
const MAX_REPORTS = 5;
let sent = 0;
const seen = new Set<string>();

// Tells CollegeBox about an error in the browser: the message and the page, nothing else.
export function reportClientError(error: unknown) {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === "string" ? error : "";
  if (!message || sent >= MAX_REPORTS || seen.has(message)) return;
  // Network blips and aborted requests are expected on phones; they are not bugs.
  if (/Failed to fetch|Load failed|NetworkError|AbortError|ResizeObserver loop/i.test(message)) return;
  seen.add(message);
  sent += 1;
  void fetch("/api/v1/client-errors", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: message.slice(0, 500), path: window.location.pathname.slice(0, 300) }), keepalive: true }).catch(() => undefined);
}

// Reports uncaught errors from CollegeBox's own scripts (not browser extensions). Renders nothing.
export function ErrorReporter() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (event.filename && !event.filename.startsWith(window.location.origin)) return;
      reportClientError(event.error ?? event.message);
    };
    const onRejection = (event: PromiseRejectionEvent) => reportClientError(event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
