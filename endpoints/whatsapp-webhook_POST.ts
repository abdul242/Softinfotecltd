import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "../helpers/db";

export const flootPublic = true;
export const flootPreviewPublic = true;

type WhatsAppWebhook = {
  object?: string;
  entry?: Array<{
   10	    id?: string;
   11	    changes?: Array<{
   12	      field?: string;
   13	      value?: {
   14	        messages?: Array<Record<string, any>>;
   15	        statuses?: Array<Record<string, any>>;
   16	        contacts?: Array<Record<string, any>>;
   17	        metadata?: Record<string, any>;
   18	      };
   19	    }>;
   20	  }>;
   21	};
   22	
   23	function safeEqualHex(a: string, b: string): boolean {
   24	  if (!/^[a-f0-9]+$/i.test(a) || !/^[a-f0-9]+$/i.test(b) || a.length !== b.length) return false;
   25	  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
   26	}
   27	
   28	function messageSummary(message: Record<string, any>): string {
   29	  const type = String(message.type || "unknown");
   30	  const text = message.text?.body || message.button?.text || message.interactive?.button_reply?.title || message.interactive?.list_reply?.title || "";
   31	  return [`Incoming WhatsApp message (${type})`, text ? String(text).slice(0, 2500) : "Non-text message received", `Message ID: ${String(message.id || "unknown")}`].join("\n");
   32	}
   33	
   34	export async function handle(request: Request): Promise<Response> {
   35	  const env = process.env as Record<string, string | undefined>;
   36	  const appSecret = env.WHATSAPP_PROD_APP_SECRET || env.WHATSAPP_APP_SECRET || env.WHATSAPP_TEST_APP_SECRET;
   37	  if (!appSecret) return Response.json({ error: "WhatsApp webhook signing secret is not configured" }, { status: 503 });
   38	
   39	  const rawBody = await request.text();
   40	  const signature = request.headers.get("x-hub-signature-256") || "";
   41	  const supplied = signature.startsWith("sha256=") ? signature.slice(7) : "";
   42	  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
   43	  if (!supplied || !safeEqualHex(supplied, expected)) {
   44	    return Response.json({ error: "Invalid webhook signature" }, { status: 401 });
   45	  }
   46	
   47	  let payload: WhatsAppWebhook;
   48	  try {
   49	    payload = JSON.parse(rawBody) as WhatsAppWebhook;
   50	  } catch {
   51	    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
   52	  }
   53	
   54	  if (payload.object !== "whatsapp_business_account") {
   55	    return Response.json({ received: true, ignored: "unsupported_object" }, { status: 200 });
   56	  }
   57	
   58	  const logs: Array<{ channel: string; recipient: string | null; message: string; status: string; userId: null; requestId: null; sentAt: null; error: string | null }> = [];
   59	  for (const entry of payload.entry || []) {
   60	    for (const change of entry.changes || []) {
   61	      const value = change.value || {};
   62	      for (const incoming of value.messages || []) {
   63	        const sender = String(incoming.from || "unknown");
   64	        logs.push({
   65	          channel: "whatsapp_inbound",
   66	          recipient: sender,
   67	          message: messageSummary(incoming),
   68	          status: "received",
   69	          userId: null,
   70	          requestId: null,
   71	          sentAt: null,
   72	          error: null,
   73	        });
   74	      }
   75	      for (const status of value.statuses || []) {
   76	        const recipient = String(status.recipient_id || "unknown");
   77	        const state = String(status.status || "unknown");
   78	        const errors = Array.isArray(status.errors) ? status.errors.map((item: any) => item?.title || item?.message || item?.code).filter(Boolean).join("; ") : "";
   79	        logs.push({
   80	          channel: "whatsapp_status",
   81	          recipient,
   82	          message: [`WhatsApp message status: ${state}`, `Message ID: ${String(status.id || "unknown")}`, status.timestamp ? `Timestamp: ${String(status.timestamp)}` : "", errors ? `Errors: ${errors}` : ""].filter(Boolean).join("\n"),
   83	          status: state,
   84	          userId: null,
   85	          requestId: null,
   86	          sentAt: null,
   87	          error: errors || null,
   88	        });
   89	      }
   90	    }
   91	  }
   92	
   93	  if (logs.length) await db.insertInto("notificationLogs").values(logs).execute();
   94	  return Response.json({ received: true, eventsStored: logs.length }, { status: 200 });
   95	}
   96	

