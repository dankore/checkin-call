"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";

type State = "loading" | "installed" | "ready" | "ios" | "other";

function detect(): State {
  if (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) {
    return "installed";
  }
  if (window.__installPrompt) return "ready";
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return "ios";
  return "other";
}

/** "Add to Home Screen" in one tap where the browser allows it, with steps where it doesn't. */
export function InstallApp() {
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    const update = () => setState(detect());
    const timer = window.setTimeout(update, 0);
    window.addEventListener("installable", update);
    window.addEventListener("appinstalled", update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("installable", update);
      window.removeEventListener("appinstalled", update);
    };
  }, []);

  async function install() {
    const prompt = window.__installPrompt;
    if (!prompt) return;
    track("Install prompt opened");
    await prompt.prompt();
    const choice = await prompt.userChoice;
    track("Install prompt answered", { outcome: choice.outcome });
    window.__installPrompt = null;
    setState(detect());
  }

  if (state === "loading") return null;
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-4">
      <div>
        <p className="font-semibold">Install the app</p>
        <p className="text-sm text-muted">
          {state === "installed"
            ? "You’re using the app. Thanks!"
            : state === "ios"
              ? "In Safari, tap Share, then Add to Home Screen."
              : state === "ready"
                ? "Open CheckIn Call from your home screen, like any app."
                : "Use your browser’s menu: Install app, or Add to Home Screen."}
        </p>
      </div>
      {state === "ready" && (
        <button onClick={install} className="btn-primary shrink-0">
          Install
        </button>
      )}
    </div>
  );
}
