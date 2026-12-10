"use client";

import { useEffect, useState } from "react";
import { TabBar } from "../TabBar";

const SECTIONS = [
  { id: "top", label: "Home", icon: "home" },
  { id: "how", label: "How", icon: "steps" },
  { id: "trust", label: "Safety", icon: "lock" },
  { id: "pricing", label: "Pricing", icon: "tag" },
] as const;

/** Phone tab bar for the landing page: jumps between sections and lights up the one in view. */
export function LandingTabs() {
  const [current, setCurrent] = useState<string>("top");

  useEffect(() => {
    const seen = new Map<string, number>();
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        let best = "top";
        let ratio = 0;
        for (const s of SECTIONS) {
          const r = seen.get(s.id) ?? 0;
          if (r > ratio) [best, ratio] = [s.id, r];
        }
        if (ratio > 0) setCurrent(best);
      },
      { threshold: [0, 0.15, 0.35, 0.6, 0.85] },
    );
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) watcher.observe(el);
    }
    return () => watcher.disconnect();
  }, []);

  return (
    <TabBar
      id="landing"
      label="Page sections"
      tabs={[
        ...SECTIONS.map((s) => ({ href: `#${s.id}`, label: s.label, icon: s.icon, current: current === s.id })),
        { href: "/signup", label: "Start", icon: "start" as const, current: false },
      ]}
    />
  );
}
