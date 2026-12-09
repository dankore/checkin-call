"use client";

import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

const EASE = [0.2, 0.7, 0.2, 1] as const;

const PEOPLE = [
  { src: "/photos/hero-grandma.jpg", name: "Mama", where: "Lagos, every morning", alt: "A grandmother in a bright wrapper laughing on the phone on her porch" },
  { src: "/photos/m-student.jpg", name: "Mei", where: "At college, 7 PM", alt: "A college student on her dorm bed, smiling on a phone call among her books" },
  { src: "/photos/m-hospital.jpg", name: "Carlos", where: "After surgery", alt: "A man in a hospital bed smiling as he talks on the phone, flowers beside him" },
  { src: "/photos/m-grandfather.jpg", name: "Dada ji", where: "In his garden", alt: "A bearded grandfather laughing on the phone in a sunny garden with a cup of chai" },
  { src: "/photos/m-nightshift.jpg", name: "Omar", where: "Night shift, 2 AM", alt: "A night-shift security guard smiling on a phone call in a parking garage" },
  { src: "/photos/m-grandmother.jpg", name: "Grandma Ruth", where: "Lives alone", alt: "An elderly woman in her armchair, knitting and smiling on the home phone" },
];

const RING_MS = 2100;
const REST_MS = 3200;

/** Six people across the world, called one after another until everyone has checked in. */
export function Montage({ className = "" }: { className?: string }) {
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const inView = useInView(root, { amount: 0.3 });
  const [active, setActive] = useState(0);
  const playing = inView && !reduced;

  useEffect(() => {
    if (!playing) return;
    const wait = active === PEOPLE.length ? REST_MS : RING_MS;
    const timer = window.setTimeout(() => setActive((a) => (a + 1) % (PEOPLE.length + 1)), wait);
    return () => window.clearTimeout(timer);
  }, [playing, active]);

  const current = reduced ? PEOPLE.length : active;

  return (
    <div ref={root} className={`grid grid-cols-3 gap-2.5 sm:gap-3.5 ${className}`}>
      {PEOPLE.map((p, i) => {
        const ringing = i === current;
        const done = i < current;
        return (
          <motion.figure
            key={p.src}
            initial={reduced ? false : { opacity: 0, y: 36, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.9, delay: 0.15 + i * 0.09, ease: EASE }}
            className={`relative aspect-[3/4] overflow-hidden rounded-[18px] bg-sunken shadow-[var(--shadow-lift)] sm:rounded-[24px] ${
              i % 3 === 1 ? "translate-y-6 sm:translate-y-10" : ""
            }`}
          >
            <motion.img
              src={p.src}
              alt={p.alt}
              loading={i < 3 ? "eager" : "lazy"}
              fetchPriority={i === 0 ? "high" : "auto"}
              className="h-full w-full object-cover"
              animate={reduced ? undefined : { scale: ringing ? 1.08 : 1.02 }}
              transition={{ duration: 2.4, ease: EASE }}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-[inherit] transition-shadow duration-500"
              style={{ boxShadow: ringing ? "inset 0 0 0 3px var(--gold-500)" : "inset 0 0 0 1px rgb(255 255 255 / 0.12)" }}
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent px-2.5 pb-2.5 pt-10 text-white sm:px-3.5 sm:pb-3.5">
              <figcaption>
                <span className="block font-display text-base leading-tight font-medium sm:text-xl">{p.name}</span>
                <span className="hidden text-xs text-white/80 sm:block">{p.where}</span>
              </figcaption>
            </div>
            <AnimatePresence>
              {(ringing || done) && (
                <motion.span
                  key={ringing ? "ring" : "done"}
                  initial={{ opacity: 0, y: -6, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.35, ease: EASE }}
                  className="absolute top-2 right-2 flex items-center gap-1.5 rounded-full bg-black/45 px-2 py-1 text-[0.6875rem] font-semibold text-white backdrop-blur-md sm:top-3 sm:right-3 sm:px-2.5 sm:text-xs"
                >
                  {ringing ? (
                    <>
                      <motion.span
                        className="h-1.5 w-1.5 rounded-full bg-gold"
                        animate={{ opacity: [1, 0.25, 1] }}
                        transition={{ duration: 0.9, repeat: Infinity }}
                      />
                      Calling…
                    </>
                  ) : (
                    <>
                      <svg viewBox="0 0 16 16" className="h-3 w-3 text-gold" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                        <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span className="hidden sm:inline">Checked in</span>
                    </>
                  )}
                </motion.span>
              )}
            </AnimatePresence>
          </motion.figure>
        );
      })}
    </div>
  );
}
