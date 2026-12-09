"use client";

import { useSyncExternalStore } from "react";

type Mode = "day" | "night";

function subscribe(onChange: () => void) {
  const watcher = new MutationObserver(onChange);
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
  return () => watcher.disconnect();
}

const current = () => (document.documentElement.getAttribute("data-mode") as Mode) ?? "day";

/** Day/Night switch. The page opens in the device's mode; a choice here is remembered. */
export function ModeSwitch({ className = "" }: { className?: string }) {
  const mode = useSyncExternalStore<Mode | null>(subscribe, current, () => null);

  function pick(next: Mode) {
    document.documentElement.setAttribute("data-mode", next);
    try {
      localStorage.setItem("mode", next);
    } catch {}
  }

  return (
    <div
      role="radiogroup"
      aria-label="Day or night"
      className={`inline-flex rounded-[var(--radius-control)] bg-ink/7 p-1 text-sm font-semibold ${className}`}
    >
      {(["day", "night"] as const).map((m) => (
        <button
          key={m}
          role="radio"
          aria-checked={mode === m}
          onClick={() => pick(m)}
          className={`rounded-[10px] px-3 py-1.5 transition ${mode === m ? "seg-on" : "text-muted hover:text-ink"}`}
        >
          {m === "day" ? "Day" : "Night"}
        </button>
      ))}
    </div>
  );
}
