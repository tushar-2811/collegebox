"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

// The hero's "CollegeBox AI …" line: types a phrase, holds it, deletes it, then types the next, on a loop. With
// reduced motion it simply shows the first phrase. The full list is always available to screen readers.
export function AiTypingLine({ label, lines }: { label: string; lines: string[] }) {
  const [index, setIndex] = useState(0);
  const [length, setLength] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [still, setStill] = useState(false);
  const line = lines[index % lines.length];

  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => setStill(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (still) return;
    let delay = deleting ? 22 : 42;
    let next: () => void;
    if (!deleting && length < line.length) next = () => setLength(length + 1);
    else if (!deleting) { delay = 1900; next = () => setDeleting(true); }
    else if (length > 0) next = () => setLength(length - 1);
    else { delay = 300; next = () => { setDeleting(false); setIndex((current) => (current + 1) % lines.length); }; }
    const timer = window.setTimeout(next, index === 0 && length === 0 && !deleting ? 900 : delay);
    return () => window.clearTimeout(timer);
  }, [still, deleting, length, line.length, lines.length, index]);

  return (
    <p className="credit-ai-line">
      <span className="credit-ai-line-avatar" aria-hidden><Sparkles size={15} /></span>
      <span className="credit-ai-line-text">
        <strong>{label}</strong>{" "}
        <span aria-hidden>{still ? lines[0] : line.slice(0, length)}</span>
        {still ? null : <span className="ai-caret" aria-hidden />}
        <span className="credit-sr-only">{lines.join(", ")}</span>
      </span>
    </p>
  );
}
