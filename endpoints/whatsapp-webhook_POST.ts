import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "../helpers/db";

export const flootPublic = true;
export const flootPreviewPublic = true;

type WhatsAppWebhook = {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        messages?: Array<Record<string, any>>;
        statuses?: Array<Record<string, any>>;
        contacts?: Array<Record<string, any>>;
        metadata?: Record<string, any>;
      };
    }>;
  }>;
};

function safeEqualHex(a: string, b: string): boolean {
  if (!/^[a-f0-9]+$/i.test(a) || !/^[a-f0-9]+$/i.test(b) || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

function messageSummary(message: Record<string, any>): string {
  const type = String(message.type || "unknown");
  const text = message.text?.body || message.button?.text || message.interactive?.button_reply?.title || message.interactive?.list_reply?.title || "";
  return [`Incoming WhatsApp message (${type})`, text ? String(text).slice(0, 2500) : "Non-text message received", `Message ID: ${String(message.id || "unknown")}`].join("\n");
}

export async function handle(request: Request): Promise<Response> {
  const env = process.env as Record<string, string | undefined>;
  const appSecret = env.WHATSAPP_PROD_APP_SECRET || env.WHATSAPP_APP_SECRET || env.WHATSAPP_TEST_APP_SECRET;
  if (!appSecret) return Response.json({ error: "WhatsApp webhook signing secret is not configured" }, { status: 503 });

  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256") || "";
  const supplied = signature.startsWith("sha256=") ? signature.slice(7) : "";
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  if (!supplied || !safeEqualHex(supplied, expected)) {
    return Response.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  let payload: WhatsAppWebhook;
  try {
    payload = JSON.parse(rawBody) as WhatsAppWebhook;
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (payload.object !== "whatsapp_business_account") {
    return Response.json({ received: true, ignored: "unsupported_object" }, { status: 200 });
  }

  const logs: Array<{ channel: string; recipient: string | null; message: string; status: string; userId: null; requestId: null; sentAt: null; error: string | null }> = [];
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      for (const incoming of value.messages || []) {
        const sender = String(incoming.from || "unknown");
        logs.push({
          channel: "whatsapp_inbound",
          recipient: sender,
          message: messageSummary(incoming),
          status: "received",
          userId: null,
          requestId: null,
          sentAt: null,
          error: null,
        });
      }
      for (const status of value.statuses || []) {
        const recipient = String(status.recipient_id || "unknown");
        const state = String(status.status || "unknown");
        const errors = Array.isArray(status.errors) ? status.errors.map((item: any) => item?.title || item?.message || item?.code).filter(Boolean).join("; ") : "";
        logs.push({
          channel: "whatsapp_status",
          recipient,
          message: [`WhatsApp message status: ${state}`, `Message ID: ${String(status.id || "unknown")}`, status.timestamp ? `Timestamp: ${String(status.timestamp)}` : "", errors ? `Errors: ${errors}` : ""].filter(Boolean).join("\n"),
          status: state,
          userId: null,
          requestId: null,
          sentAt: null,
          error: errors || null,
        });
      }
    }
  }

  if (logs.length) await db.insertInto("notificationLogs").values(logs).execute();
  return Response.json({ received: true, eventsStored: logs.length }, { status: 200 });
}
