"use client";

import { ArrowUp, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CreditPageCopy } from "@/lib/student-money/config";

type Stage = "idle" | "asked" | "typing" | "answering" | "done";

// An illustrative chat with the CollegeBox AI, played once when it scrolls into view: the question appears, the AI
// "types", then its answer streams in word by word. With reduced motion (or no IntersectionObserver) it simply shows
// the finished conversation. Nothing here talks to a real assistant.
export function AiChatDemo({ chat }: { chat: CreditPageCopy["vision"]["chat"] }) {
  const root = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [words, setWords] = useState(0);
  const answer = chat.answer.split(" ");

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const timers: number[] = [];
    const later = (callback: () => void, ms: number) => timers.push(window.setTimeout(callback, ms));
    const play = () => {
      later(() => setStage("asked"), 150);
      later(() => setStage("typing"), 750);
      later(() => setStage("answering"), 2000);
    };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !("IntersectionObserver" in window)) {
      later(() => { setStage("done"); setWords(answer.length); }, 0);
      return () => timers.forEach((timer) => window.clearTimeout(timer));
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      play();
    }, { threshold: 0.45 });
    observer.observe(element);
    return () => { observer.disconnect(); timers.forEach((timer) => window.clearTimeout(timer)); };
  }, [answer.length]);

  // Stream the answer a word at a time once the "typing" pause is over.
  useEffect(() => {
    if (stage !== "answering") return;
    if (words >= answer.length) {
      const timer = window.setTimeout(() => setStage("done"), 200);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setWords((count) => count + 1), 55);
    return () => window.clearTimeout(timer);
  }, [stage, words, answer.length]);

  const asked = stage !== "idle";
  const answering = stage === "answering" || stage === "done";

  return (
    <div className={`ai-chat stage-${stage}`} ref={root} aria-label={`${chat.label}: ${chat.question} ${chat.answer}`} role="img">
      <div className="ai-chat-head" aria-hidden>
        <span className="ai-avatar"><Sparkles size={16} /></span>
        <span className="ai-chat-name"><strong>CollegeBox AI</strong><span><i className="ai-online" />{chat.label}</span></span>
      </div>
      <div className="ai-chat-body" aria-hidden>
        <p className={`ai-bubble user${asked ? " is-shown" : ""}`}>{chat.question}</p>
        {stage === "typing" ? <p className="ai-bubble bot typing"><i /><i /><i /></p> : null}
        {answering ? (
          <p className="ai-bubble bot is-shown">
            {answer.slice(0, words).join(" ")}
            {stage === "answering" ? <span className="ai-caret" /> : null}
          </p>
        ) : null}
        {chat.suggestions.length ? (
          <div className={`ai-suggestions${stage === "done" ? " is-shown" : ""}`}>
            {chat.suggestions.map((suggestion) => <span key={suggestion}>{suggestion}</span>)}
          </div>
        ) : null}
      </div>
      <div className="ai-chat-input" aria-hidden>
        <span>{chat.placeholder}</span>
        <span className="ai-send"><ArrowUp size={16} strokeWidth={2.6} /></span>
      </div>
    </div>
  );
}
