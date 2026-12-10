import { ConflictException, PinpointSMSVoiceV2Client, SendTextMessageCommand } from "@aws-sdk/client-pinpoint-sms-voice-v2";
import { SendWhatsAppMessageCommand, SocialMessagingClient } from "@aws-sdk/client-socialmessaging";
import { countryForPhone } from "../../src/lib/countries.ts";
import type { Person, TextPlace, TextSettings } from "../../src/lib/types.ts";
import { db } from "./db.ts";
import { env } from "./env.ts";

const sms = new PinpointSMSVoiceV2Client({});
const whatsapp = new SocialMessagingClient({});

const GSM = /^[A-Za-z0-9 \n\r@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;
const GSM_EXTENDED = /[\^{}\\[~\]|€]/g;

/** Swaps curly quotes and dashes so the text stays in the cheaper GSM alphabet. */
export function plain(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s*[\u2013\u2014]\s*/g, ", ")
    .replace(/\u2026/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

/** How many SMS segments carriers bill for this body. */
export function segments(body: string): number {
  if (GSM.test(body)) {
    const length = body.length + (body.match(GSM_EXTENDED)?.length ?? 0);
    return length <= 160 ? 1 : Math.ceil(length / 153);
  }
  const units = body.length;
  return units <= 70 ? 1 : Math.ceil(units / 67);
}

type Channel = TextPlace["text_channel"];

async function placeFor(phone: string): Promise<TextPlace | null> {
  const { data } = await db()
    .from("countries")
    .select("id, texting, credits_per_text, text_channel")
    .eq("id", countryForPhone(phone).id)
    .maybeSingle();
  return (data as TextPlace | null) ?? null;
}

function ready(channel: Channel): boolean {
  return channel === "whatsapp" ? Boolean(env.whatsappPhoneId) : Boolean(env.smsFrom);
}

async function deliver(channel: Channel, phone: string, body: string, code?: string) {
  if (channel === "sms") {
    await sms.send(
      new SendTextMessageCommand({
        DestinationPhoneNumber: phone,
        OriginationIdentity: env.smsFrom,
        MessageBody: body,
        MessageType: "TRANSACTIONAL",
        ConfigurationSetName: env.smsConfigSet || undefined,
      }),
    );
    return;
  }
  // WhatsApp only allows approved templates for messages we start.
  const template = code
    ? {
        name: "checkin_code",
        language: { code: "en" },
        components: [
          { type: "body", parameters: [{ type: "text", text: code }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
        ],
      }
    : { name: "checkin_alert", language: { code: "en" }, components: [{ type: "body", parameters: [{ type: "text", text: body }] }] };
  await whatsapp.send(
    new SendWhatsAppMessageCommand({
      originationPhoneNumberId: env.whatsappPhoneId,
      metaApiVersion: "v20.0",
      message: new TextEncoder().encode(
        JSON.stringify({ messaging_product: "whatsapp", to: phone.slice(1), type: "template", template }),
      ),
    }),
  );
}

const optedOut = (e: unknown) =>
  e instanceof ConflictException && /OPTED_OUT/.test(String((e as { Reason?: string }).Reason ?? e.message));

/**
 * Texts the account holder, if they turned texts on for this kind of message, and charges credits for it.
 * Never throws: email is the main channel and must not depend on this.
 */
export async function textOwner(person: Person, kind: "alert" | "summary", body: string) {
  try {
    const { data } = await db()
      .from("text_settings")
      .select("phone, verified_at, mode, opted_out_at")
      .eq("owner_id", person.owner_id)
      .maybeSingle();
    const settings = data as TextSettings | null;
    if (!settings?.verified_at || settings.mode === "off") return;
    if (kind === "summary" && settings.mode !== "all") return;
    const place = await placeFor(settings.phone);
    if (!place?.texting || !ready(place.text_channel)) return;

    const message = plain(`CheckIn Call: ${body}`);
    const parts = place.text_channel === "whatsapp" ? 1 : segments(message);
    const { data: charged, error } = await db().rpc("charge_text", {
      owner: person.owner_id,
      segments: parts,
      note: `Text about ${person.name}`,
    });
    if (error) throw new Error(`charge_text: ${error.message}`);
    if (!charged) return;

    try {
      await deliver(place.text_channel, settings.phone, message);
    } catch (e) {
      await db()
        .from("credit_ledger")
        .insert({ owner_id: person.owner_id, delta: charged, kind: "text", note: "Text not delivered, credits returned" });
      if (optedOut(e)) {
        await db()
          .from("text_settings")
          .update({ mode: "off", opted_out_at: new Date().toISOString() })
          .eq("owner_id", person.owner_id);
        return;
      }
      throw e;
    }
  } catch (e) {
    console.error("text failed", e);
  }
}

/** Sends waiting verification codes (free) and forgets old ones. */
export async function sendPendingCodes() {
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data, error } = await db()
    .from("text_outbox")
    .select("id, phone, body")
    .is("sent_at", null)
    .is("error", null)
    .gte("created_at", since)
    .order("created_at")
    .limit(50);
  if (error) throw new Error(`sendPendingCodes: ${error.message}`);

  for (const row of data as { id: number; phone: string; body: string }[]) {
    const place = await placeFor(row.phone);
    if (!place?.texting || !ready(place.text_channel)) {
      await db().from("text_outbox").update({ error: "texting is off" }).eq("id", row.id);
      continue;
    }
    try {
      await deliver(place.text_channel, row.phone, row.body, row.body.match(/\b\d{6}\b/)?.[0]);
      await db().from("text_outbox").update({ sent_at: new Date().toISOString() }).eq("id", row.id);
    } catch (e) {
      console.error("code text failed", e);
      await db()
        .from("text_outbox")
        .update({ error: optedOut(e) ? "opted out" : String((e as Error).message).slice(0, 300) })
        .eq("id", row.id);
    }
  }

  const old = new Date(Date.now() - 2 * 86_400_000).toISOString();
  await db().from("text_outbox").delete().lt("created_at", old);
}
