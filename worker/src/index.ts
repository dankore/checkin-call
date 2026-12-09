import { tick } from "./dispatch.ts";
import { processCall } from "./process.ts";
import { handleSma, type SmaEvent } from "./sma.ts";

type WorkerEvent =
  | SmaEvent
  | { type: "tick" }
  | { type: "process"; callId: string }
  | { source: "aws.events" | "aws.scheduler"; "detail-type"?: string };

export async function handler(event: WorkerEvent) {
  if ("InvocationEventType" in event) {
    try {
      return await handleSma(event);
    } catch (e) {
      console.error("sma handler failed", event.InvocationEventType, e);
      const callId = event.CallDetails?.Participants?.[0]?.CallId;
      return {
        SchemaVersion: "1.0",
        Actions:
          event.InvocationEventType === "HANGUP"
            ? []
            : [
                {
                  Type: "Speak",
                  Parameters: {
                    CallId: callId,
                    Text: "Sorry, something went wrong on our end. We'll call back later. Goodbye.",
                    Engine: "neural",
                    LanguageCode: "en-US",
                    VoiceId: "Joanna",
                  },
                },
                { Type: "Hangup", Parameters: { SipResponseCode: "0" } },
              ],
      };
    }
  }
  if ("type" in event && event.type === "process") return processCall(event.callId);
  return tick();
}
