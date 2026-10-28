"use client";

import { LoaderCircle } from "lucide-react";
import { createPortal } from "react-dom";

// A full-screen "Updating…" overlay for anything that reloads what is on screen (filters, pickers, tabs). It fades in
// after a short delay, so quick updates don't flash, and blocks clicks so a second change can't start mid-update.
export function LoadingOverlay({ show, label = "Updating…" }: { show: boolean; label?: string }) {
  if (!show || typeof document === "undefined") return null;
  return createPortal(
    // The overlay is portalled out of links and forms; stop its clicks bubbling back to them through React.
    <div className="loading-overlay" role="status" aria-live="polite" onClick={(event) => event.stopPropagation()}>
      <div className="loading-overlay-card"><LoaderCircle className="spin" size={22} aria-hidden /> {label}</div>
    </div>,
    document.body,
  );
}
