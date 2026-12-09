"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

const EASE = [0.2, 0.7, 0.2, 1] as const;

/** Fades and lifts its children into place the first time they scroll into view. */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 28,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.8, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/** A photograph that drifts a little slower than the page as you scroll past it. */
export function Drift({
  src,
  alt,
  className = "",
  strength = 40,
  priority = false,
}: {
  src: string;
  alt: string;
  className?: string;
  strength?: number;
  priority?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], reduced ? [0, 0] : [-strength, strength]);
  return (
    <div ref={ref} className={`relative overflow-hidden ${className}`}>
      <motion.img
        src={src}
        alt={alt}
        style={{ y }}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        className="absolute inset-[-8%] h-[116%] w-[116%] max-w-none object-cover"
      />
    </div>
  );
}

/** A line that draws itself as the section scrolls by. */
export function DrawLine({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 80%", "end 40%"] });
  const reduced = useReducedMotion();
  const scaleX = useTransform(scrollYProgress, [0, 1], reduced ? [1, 1] : [0, 1]);
  return (
    <div ref={ref} className={`h-[3px] overflow-hidden rounded-full bg-line ${className}`}>
      <motion.div style={{ scaleX, transformOrigin: "left" }} className="h-full w-full bg-soil" />
    </div>
  );
}
