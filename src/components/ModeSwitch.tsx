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
export function ModeSwitch({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const mode = useSyncExternalStore<Mode | null>(subscribe, current, () => null);

  function pick(next: Mode) {
    document.documentElement.setAttribute("data-mode", next);
    try {
      localStorage.setItem("mode", next);
    } catch {}
  }

  if (compact) {
    const next = mode === "night" ? "day" : "night";
    return (
      <button
        type="button"
        onClick={() => pick(next)}
        aria-label={mode ? `Switch to ${next}` : "Day or night"}
        className={`grid h-11 w-11 place-items-center rounded-full text-ink-2 hover:text-ink ${className}`}
      >
        <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          {mode === "night" ? (
            <path d="M12 3v1.5M12 19.5V21M4.6 4.6l1.1 1.1M18.3 18.3l1.1 1.1M3 12h1.5M19.5 12H21M4.6 19.4l1.1-1.1M18.3 5.7l1.1-1.1M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9" />
          ) : (
            <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5" />
          )}
        </svg>
      </button>
    );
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
