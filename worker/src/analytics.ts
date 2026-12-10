// Server-side product events to Umami (analytics.dankore.com). Never send names, emails, phones or ids.

const ENDPOINT = "https://analytics.dankore.com/api/send";
const WEBSITE_ID = "e2337833-0722-4945-af0e-637a636010c0";
// Umami drops requests that look like bots, so the worker identifies as a browser.
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

type EventData = Record<string, string | number | boolean>;

/** Sends one event. Waits at most 1.5 s and never throws, so a slow analytics server can't hold up a call. */
export async function trackServer(name: string, data?: EventData): Promise<void> {
  if (process.env.UMAMI_OFF === "1") return;
  try {
    await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": USER_AGENT },
      body: JSON.stringify({
        type: "event",
        payload: { website: WEBSITE_ID, hostname: "checkin.dankore.com", url: "/worker", language: "en-US", name, data },
      }),
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // Analytics must never break the worker.
  }
}
