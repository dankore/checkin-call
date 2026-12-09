"use client";

import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

const EASE = [0.2, 0.7, 0.2, 1] as const;

const LINES = [
  { who: "call", text: "Good morning, Mama. It’s your check-in from Fatima. How did you sleep?" },
  { who: "them", text: "Very well, my dear. I was up early to water the plants." },
  { who: "call", text: "Glad you slept well. Did you take your medicine today?" },
  { who: "them", text: "Yes, with my tea. Tell Fatima to call me Sunday!" },
] as const;

/** Steps: 0 ringing, 1 to 4 a line each, 5 the note to the family. */
const STEP_MS = [1900, 2300, 2300, 2300, 2300, 4200];

export function CallScene({ className = "" }: { className?: string }) {
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const inView = useInView(root, { amount: 0.35 });
  const [step, setStep] = useState(0);
  const playing = inView && !reduced;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setStep((s) => (s + 1) % STEP_MS.length), STEP_MS[step]);
    return () => window.clearTimeout(timer);
  }, [playing, step]);

  const shown = reduced ? 5 : step;

  return (
    <div ref={root} className={`relative ${className}`}>
      <div className="glass overflow-hidden p-5 text-ink sm:p-6">
        <div className="flex items-center gap-3">
          <span className="relative grid h-11 w-11 place-items-center rounded-full seg-on">
            {playing && shown === 0 && (
              <>
                <motion.span
                  className="absolute inset-0 rounded-full border-2 border-silver"
                  animate={{ scale: [1, 1.9], opacity: [0.7, 0] }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: "easeOut" }}
                />
                <motion.span
                  className="absolute inset-0 rounded-full border-2 border-silver"
                  animate={{ scale: [1, 1.9], opacity: [0.7, 0] }}
                  transition={{ duration: 1.2, delay: 0.6, repeat: Infinity, ease: "easeOut" }}
                />
              </>
            )}
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[0.8125rem] font-semibold text-muted">Monday, 8:00 AM</p>
            <p className="truncate font-display text-xl font-medium">
              {shown === 0 ? "Calling Mama…" : shown < 5 ? "On the call with Mama" : "Call finished, 2 min"}
            </p>
          </div>
          <Wave active={playing && shown > 0 && shown < 5} />
        </div>

        <div className="mt-5 min-h-[13.5rem] space-y-2.5 text-[0.9375rem] leading-snug">
          <AnimatePresence initial={false}>
            {LINES.slice(0, Math.min(shown, 4)).map((line, i) => (
              <motion.p
                key={i}
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: EASE }}
                className={
                  line.who === "call"
                    ? "mr-8 rounded-2xl rounded-tl-md bg-paper/80 px-3.5 py-2.5"
                    : "ml-8 rounded-2xl rounded-tr-md seg-on px-3.5 py-2.5"
                }
              >
                {line.text}
              </motion.p>
            ))}
          </AnimatePresence>
        </div>
      </div>

      <AnimatePresence>
        {shown === 5 && (
          <motion.div
            key="note"
            initial={reduced ? false : { opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.6, ease: EASE }}
            className="card absolute -bottom-10 left-4 right-4 p-4 sm:-left-10 sm:right-10"
          >
            <p className="flex items-center gap-2 text-[0.8125rem] font-semibold text-muted">
              <span className="h-2 w-2 rounded-full bg-gold" aria-hidden />
              Note to Fatima · 8:03 AM
            </p>
            <p className="mt-1.5 font-semibold text-ink">Mama is in good spirits.</p>
            <p className="mt-0.5 text-sm text-ink-2">Slept well, took her medicine with tea. Wants you to call Sunday.</p>
            <div className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-ok">
              <span className="rounded-full bg-ok-soft px-2 py-0.5">Mood: good</span>
              <span className="rounded-full bg-ok-soft px-2 py-0.5">Same as usual</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Wave({ active }: { active: boolean }) {
  return (
    <div className="flex h-6 items-center gap-[3px]" aria-hidden>
      {[0.5, 0.9, 0.6, 1, 0.7].map((h, i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full bg-muted"
          style={{ height: 22 }}
          initial={false}
          animate={active ? { scaleY: [h * 0.4, h, h * 0.3, h * 0.8] } : { scaleY: 0.18 }}
          transition={active ? { duration: 1.1, repeat: Infinity, repeatType: "mirror", delay: i * 0.12 } : { duration: 0.3 }}
        />
      ))}
    </div>
  );
}
