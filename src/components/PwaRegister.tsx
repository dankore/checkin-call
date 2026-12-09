"use client";

import { useEffect } from "react";

export type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

declare global {
  interface Window {
    __installPrompt?: InstallEvent | null;
  }
}

/** Registers the service worker and keeps the browser's install prompt for the Menu page. */
export function PwaRegister() {
  useEffect(() => {
    const keep = (e: Event) => {
      e.preventDefault();
      window.__installPrompt = e as InstallEvent;
      window.dispatchEvent(new Event("installable"));
    };
    window.addEventListener("beforeinstallprompt", keep);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return () => window.removeEventListener("beforeinstallprompt", keep);
  }, []);
  return null;
}
