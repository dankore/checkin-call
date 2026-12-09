import { tick } from "./dispatch.ts";
import { processCall } from "./process.ts";
import { handleFlowStep, handleLexAnswer, type FlowEvent, type LexEvent } from "./voice.ts";

type WorkerEvent =
  | FlowEvent
  | LexEvent
  | { type: "tick" }
  | { type: "process"; callId: string }
  | { source: "aws.events" | "aws.scheduler"; "detail-type"?: string };

export async function handler(event: WorkerEvent) {
  if ("Name" in event && event.Name === "ContactFlowEvent") return handleFlowStep(event);
  if ("sessionState" in event && "invocationSource" in event) return handleLexAnswer(event);
  if ("type" in event && event.type === "process") return processCall(event.callId);
  return tick();
}
