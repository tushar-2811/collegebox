"use client";

import { ArrowLeft, ArrowRight, Check, Clock3, Coins, Trophy, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { levelFor, type MoneyBasicsConfig, type MoneyLesson } from "@/lib/student-money/config";
import { useMoneyProgress } from "@/lib/student-money/progress";

type Props = { userId: string; config: Pick<MoneyBasicsConfig, "lessons" | "coinsPerCorrect" | "levels"> };

export function MoneyBasics({ userId, config }: Props) {
  const { loaded, progress, doneCount, coins, complete } = useMoneyProgress(userId, config);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = config.lessons.find((lesson) => lesson.id === openId) ?? null;
  const { current, next } = levelFor(config.levels, coins);
  const toNext = next ? Math.min(100, Math.round(((coins - current.minCoins) / Math.max(1, next.minCoins - current.minCoins)) * 100)) : 100;

  return (
    <>
      <section className="money-stats" aria-label="Your progress">
        <div className="money-stat coins"><span className="money-stat-icon" aria-hidden><Coins size={20} /></span><div><strong>{loaded ? coins : "–"}</strong><span>coins</span></div></div>
        <div className="money-stat level"><span className="money-stat-icon" aria-hidden><Trophy size={20} /></span><div><strong>{loaded ? current.name : "–"}</strong><span>{next ? `${next.minCoins - coins} coins to ${next.name}` : "Top level reached"}</span></div></div>
        <div className="money-stat lessons"><span className="money-stat-icon" aria-hidden><Check size={20} strokeWidth={3} /></span><div><strong>{loaded ? `${doneCount}/${config.lessons.length}` : "–"}</strong><span>lessons done</span></div></div>
        <div className="money-level-track" aria-hidden><span style={{ width: `${loaded ? toNext : 0}%` }} /></div>
      </section>

      <div className="money-grid">
        {config.lessons.map((lesson, index) => {
          const result = progress[lesson.id];
          return (
            <button type="button" key={lesson.id} className={`money-tile accent-${lesson.accent}${result ? " is-done" : ""}`} style={{ animationDelay: `${index * 45}ms` }} onClick={() => setOpenId(lesson.id)}>
              <span className="money-tile-emoji" aria-hidden>{lesson.emoji}</span>
              <span className="money-tile-text">
                <strong>{lesson.title}</strong>
                <span>{lesson.tagline}</span>
              </span>
              <span className="money-tile-meta">
                {result ? <span className="money-chip done"><Check size={13} strokeWidth={3} aria-hidden /> Done{result.correct && config.coinsPerCorrect ? ` · +${config.coinsPerCorrect}` : ""}</span> : <span className="money-chip"><Clock3 size={13} aria-hidden /> {lesson.minutes} min</span>}
                <ArrowRight size={18} aria-hidden className="money-tile-go" />
              </span>
            </button>
          );
        })}
      </div>

      {open ? <LessonPlayer key={open.id} lesson={open} coinsPerCorrect={config.coinsPerCorrect} onClose={() => setOpenId(null)} onFinish={(correct) => complete(open.id, correct)} /> : null}
    </>
  );
}

type Answer = { picked: number; firstTry: boolean } | null;

function LessonPlayer({ lesson, coinsPerCorrect, onClose, onFinish }: { lesson: MoneyLesson; coinsPerCorrect: number; onClose: () => void; onFinish: (correct: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<Answer>(null);
  const [wrongPicks, setWrongPicks] = useState<number[]>([]);
  const quizStep = lesson.slides.length;
  const onQuiz = step === quizStep;
  const right = answer !== null && answer.picked === lesson.quiz.answer;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function pick(option: number) {
    if (right) return;
    if (option === lesson.quiz.answer) setAnswer({ picked: option, firstTry: wrongPicks.length === 0 });
    else {
      setWrongPicks((current) => current.includes(option) ? current : [...current, option]);
      setAnswer({ picked: option, firstTry: false });
    }
  }

  function finish() {
    onFinish(Boolean(answer?.firstTry && right));
    onClose();
  }

  return (
    <dialog ref={dialog} className={`lesson-dialog accent-${lesson.accent}`} aria-labelledby="lesson-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header className="lesson-head">
        <span className="lesson-emoji" aria-hidden>{lesson.emoji}</span>
        <h2 id="lesson-title">{lesson.title}</h2>
        <button type="button" className="lesson-close" onClick={onClose} aria-label="Close lesson"><X size={20} /></button>
      </header>
      <div className="lesson-steps" aria-hidden>
        {[...lesson.slides.map((_, index) => index), quizStep].map((index) => <span key={index} className={index < step ? "done" : index === step ? "now" : ""} />)}
      </div>

      <div className="lesson-stage" key={step}>
        {onQuiz ? (
          <div className="lesson-quiz">
            <span className="lesson-kicker">Quick quiz</span>
            <h3>{lesson.quiz.question}</h3>
            <div className="lesson-options" role="group" aria-label="Answers">
              {lesson.quiz.options.map((option, index) => {
                const state = right && index === lesson.quiz.answer ? "right" : wrongPicks.includes(index) ? "wrong" : "";
                return (
                  <button type="button" key={option} className={`lesson-option ${state}${answer?.picked === index && state === "wrong" ? " shake" : ""}`} onClick={() => pick(index)} disabled={right || wrongPicks.includes(index)} aria-pressed={answer?.picked === index}>
                    <span className="lesson-option-letter" aria-hidden>{String.fromCharCode(65 + index)}</span>
                    <span>{option}</span>
                    {state === "right" ? <Check size={18} strokeWidth={3} aria-hidden /> : state === "wrong" ? <X size={18} strokeWidth={3} aria-hidden /> : null}
                  </button>
                );
              })}
            </div>
            <div className="lesson-feedback" aria-live="polite">
              {right ? (
                <div className="lesson-result right">
                  {answer?.firstTry && coinsPerCorrect ? <span className="lesson-coins-pop"><Coins size={16} aria-hidden /> +{coinsPerCorrect}</span> : null}
                  <strong>{answer?.firstTry ? "Nailed it!" : "Got there!"}</strong>
                  <p>{lesson.quiz.explain}</p>
                </div>
              ) : wrongPicks.length ? (
                <div className="lesson-result wrong"><strong>Not quite. Try another one.</strong></div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="lesson-slide">
            <span className="lesson-kicker">{step + 1} of {lesson.slides.length}</span>
            <p className="lesson-big">{lesson.slides[step].big}</p>
            <p className="lesson-text">{lesson.slides[step].text}</p>
          </div>
        )}
      </div>

      <footer className="lesson-foot">
        <Button type="button" variant="ghost" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0} aria-label="Previous"><ArrowLeft size={18} aria-hidden /> Back</Button>
        {onQuiz ? (
          <Button type="button" onClick={finish} disabled={!right}>Finish <Check size={18} strokeWidth={3} aria-hidden /></Button>
        ) : (
          <Button type="button" onClick={() => setStep((current) => current + 1)}>{step === quizStep - 1 ? "Take the quiz" : "Next"} <ArrowRight size={18} aria-hidden /></Button>
        )}
      </footer>
    </dialog>
  );
}
