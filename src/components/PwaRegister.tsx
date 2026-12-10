"use client";

import { useEffect, useState } from "react";

export type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

declare global {
  interface Window {
    __installPrompt?: InstallEvent | null;
  }
}

const RECHECK_MS = 30 * 60_000;

/**
 * Registers the service worker, checks for a new one on every visit and whenever the tab comes back,
 * offers a reload when a new version takes over, and keeps the browser's install prompt for the Menu page.
 */
export function PwaRegister() {
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    const keep = (e: Event) => {
      e.preventDefault();
      window.__installPrompt = e as InstallEvent;
      window.dispatchEvent(new Event("installable"));
    };
    window.addEventListener("beforeinstallprompt", keep);
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) {
      return () => window.removeEventListener("beforeinstallprompt", keep);
    }

    const sw = navigator.serviceWorker;
    // A first install also takes control; only a replacement means this page is out of date.
    const hadController = Boolean(sw.controller);
    const onControllerChange = () => {
      if (hadController) setUpdated(true);
    };
    sw.addEventListener("controllerchange", onControllerChange);

    let registration: ServiceWorkerRegistration | undefined;
    const check = () => registration?.update().catch(() => {});
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    sw.register("/sw.js", { updateViaCache: "none" })
      .then((r) => {
        registration = r;
        check();
      })
      .catch(() => {});
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(check, RECHECK_MS);

    return () => {
      window.removeEventListener("beforeinstallprompt", keep);
      sw.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);

  if (!updated) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-3 z-[100] mx-auto flex w-[calc(100%-1.5rem)] max-w-md items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-sm text-ink shadow-lg"
    >
      <span className="flex-1">A new version of CheckIn Call is ready.</span>
      <button type="button" className="btn-primary px-4 py-2 text-sm" onClick={() => window.location.reload()}>
        Reload
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        className="rounded-full px-2 py-1 text-ink-2 hover:text-ink"
        onClick={() => setUpdated(false)}
      >
        ✕
      </button>
    </div>
  );
}
