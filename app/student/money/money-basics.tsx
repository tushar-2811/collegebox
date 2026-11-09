"use client";

import { ArrowLeft, ArrowRight, Check, Clock3, Coins, Trophy, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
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
  // After a lesson: the next one not yet done, looking forward first, then from the top.
  const openIndex = open ? config.lessons.indexOf(open) : -1;
  const upNext = open ? [...config.lessons.slice(openIndex + 1), ...config.lessons.slice(0, openIndex)].find((lesson) => !progress[lesson.id]) ?? null : null;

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

      {open ? (
        <LessonPlayer
          key={open.id}
          lesson={open}
          coinsPerCorrect={config.coinsPerCorrect}
          alreadyEarned={Boolean(progress[open.id]?.correct)}
          standing={`${coins} coins · ${current.name}`}
          upNext={upNext}
          onFinish={(correct) => complete(open.id, correct)}
          onNext={(id) => setOpenId(id)}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </>
  );
}

type PlayerProps = {
  lesson: MoneyLesson;
  coinsPerCorrect: number;
  alreadyEarned: boolean;
  standing: string;
  upNext: MoneyLesson | null;
  onFinish: (correct: boolean) => void;
  onNext: (lessonId: string) => void;
  onClose: () => void;
};

// One lesson: a few slides, one quiz question answered with a single tap, then a short "lesson complete" screen.
// The dialog keeps one height throughout, and feedback rises from the bottom, so nothing on screen jumps.
function LessonPlayer({ lesson, coinsPerCorrect, alreadyEarned: earnedBeforeOpening, standing, upNext, onFinish, onNext, onClose }: PlayerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Fixed when the lesson opens: finishing it updates the saved progress, which mustn't change what this run earned.
  const [alreadyEarned] = useState(earnedBeforeOpening);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [picked, setPicked] = useState<number | null>(null);
  const quizStep = lesson.slides.length;
  const doneStep = quizStep + 1;
  const answered = picked !== null;
  const correct = picked === lesson.quiz.answer;
  const earnedNow = correct && !alreadyEarned && coinsPerCorrect > 0;
  const progress = Math.round(((Math.min(step, doneStep) + 1) / (doneStep + 1)) * 100);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function go(to: number) {
    setDirection(to < step ? "back" : "forward");
    setStep(to);
  }

  function finishQuiz() {
    onFinish(correct);
    go(doneStep);
  }

  return (
    <dialog ref={dialog} className={`lesson-dialog accent-${lesson.accent}`} aria-labelledby="lesson-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header className="lesson-head">
        <span className="lesson-emoji" aria-hidden>{lesson.emoji}</span>
        <h2 id="lesson-title">{lesson.title}</h2>
        <button type="button" className="lesson-close" onClick={onClose} aria-label="Close lesson"><X size={20} /></button>
        <div className="lesson-progress" role="progressbar" aria-label="Lesson progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${progress}%` }} /></div>
      </header>

      <div className={`lesson-stage ${direction}`} key={step}>
        {step < quizStep ? (
          <div className="lesson-slide">
            <span className="lesson-kicker">{step + 1} of {lesson.slides.length}</span>
            <p className="lesson-big">{lesson.slides[step].big}</p>
            <p className="lesson-text">{lesson.slides[step].text}</p>
          </div>
        ) : step === quizStep ? (
          <div className="lesson-quiz">
            <span className="lesson-kicker">Quick quiz</span>
            <h3>{lesson.quiz.question}</h3>
            <div className="lesson-options" role="group" aria-label="Answers">
              {lesson.quiz.options.map((option, index) => {
                const state = !answered ? "" : index === lesson.quiz.answer ? "is-right" : index === picked ? "is-wrong" : "is-dim";
                return (
                  <button type="button" key={option} className={`lesson-option ${state}`} style={{ "--i": index } as CSSProperties} onClick={() => setPicked(index)} disabled={answered} aria-pressed={picked === index}>
                    <span className="lesson-option-letter" aria-hidden>{state === "is-right" ? <Check size={15} strokeWidth={3.2} /> : state === "is-wrong" ? <X size={15} strokeWidth={3.2} /> : String.fromCharCode(65 + index)}</span>
                    <span className="lesson-option-text">{option}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="lesson-done">
            <div className="lesson-done-badge" aria-hidden>
              <span className="lesson-done-emoji">{lesson.emoji}</span>
              {["one", "two", "three", "four", "five", "six"].map((spark) => <i key={spark} className={`spark ${spark}`} />)}
            </div>
            <h3>Lesson complete!</h3>
            {earnedNow ? (
              <p className="lesson-done-coins"><Coins size={18} aria-hidden /> +{coinsPerCorrect} coins</p>
            ) : (
              <p className="lesson-done-note">{correct ? "Still sharp. You already have this lesson's coins." : alreadyEarned ? "You already have this lesson's coins." : `Replay it any time to win the ${coinsPerCorrect} coins.`}</p>
            )}
            <p className="lesson-done-standing">{standing}</p>
          </div>
        )}
      </div>

      <footer className={`lesson-foot${step === quizStep && answered ? (correct ? " is-right" : " is-wrong") : ""}`}>
        {step === quizStep && answered ? (
          <div className="lesson-verdict" role="status">
            <span className="lesson-verdict-icon" aria-hidden>{correct ? <Check size={20} strokeWidth={3} /> : <X size={20} strokeWidth={3} />}</span>
            <div className="lesson-verdict-text">
              <strong>{correct ? "Nailed it!" : "Not quite"}</strong>
              <p>{lesson.quiz.explain}</p>
            </div>
            {earnedNow ? <span className="lesson-verdict-coins"><Coins size={15} aria-hidden /> +{coinsPerCorrect}</span> : null}
          </div>
        ) : null}
        <div className="lesson-actions" key={step < quizStep ? "slides" : step === quizStep ? (answered ? "answered" : "quiz") : "done"}>
          {step < quizStep ? (
            <>
              <Button type="button" variant="ghost" onClick={() => go(step - 1)} disabled={step === 0}><ArrowLeft size={18} aria-hidden /> Back</Button>
              <Button type="button" onClick={() => go(step + 1)}>{step === quizStep - 1 ? "Take the quiz" : "Next"} <ArrowRight size={18} aria-hidden /></Button>
            </>
          ) : step === quizStep ? (
            answered ? (
              <Button type="button" className="lesson-continue" onClick={finishQuiz}>Continue <ArrowRight size={18} aria-hidden /></Button>
            ) : (
              <>
                <Button type="button" variant="ghost" onClick={() => go(step - 1)}><ArrowLeft size={18} aria-hidden /> Back</Button>
                <span className="lesson-hint">Tap an answer</span>
              </>
            )
          ) : (
            <>
              <Button type="button" variant="ghost" onClick={onClose}>All lessons</Button>
              {upNext ? <Button type="button" onClick={() => onNext(upNext.id)} aria-label={`Next lesson: ${upNext.title}`}>Next lesson <ArrowRight size={18} aria-hidden /></Button> : <Button type="button" onClick={onClose}>Done <Check size={18} strokeWidth={3} aria-hidden /></Button>}
            </>
          )}
        </div>
      </footer>
    </dialog>
  );
}
