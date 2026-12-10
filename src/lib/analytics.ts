// Umami (analytics.dankore.com): cookieless page views and product events. Never send names, emails, phones or ids.

export const UMAMI_SRC = "https://analytics.dankore.com/script.js";
export const UMAMI_WEBSITE_ID = "e2337833-0722-4945-af0e-637a636010c0";

/** sessionStorage key set before the Google redirect, so the landing page can count the finished sign-in. */
export const GOOGLE_PENDING = "google-sign-in";

type EventData = Record<string, string | number | boolean>;

declare global {
  interface Window {
    umami?: { track: (name: string, data?: EventData) => void };
  }
}

export function track(name: string, data?: EventData) {
  try {
    window.umami?.track(name, data);
  } catch {
    // Analytics must never break the app.
  }
}

/** Runs before Umami sends anything: folds per-person URLs into one page and drops query strings. */
export const UMAMI_BEFORE_SEND = `window.umamiBeforeSend=function(type,payload){if(payload&&payload.url){payload.url=payload.url.split("?")[0].replace(/\\/app\\/p\\/[0-9a-f-]{36}/,"/app/p/[id]")}if(payload&&payload.referrer&&payload.referrer.indexOf(location.origin)===0){payload.referrer=payload.referrer.split("?")[0].replace(/\\/app\\/p\\/[0-9a-f-]{36}/,"/app/p/[id]")}return payload};`;
