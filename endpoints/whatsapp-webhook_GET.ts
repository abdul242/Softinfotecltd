import { createHmac, timingSafeEqual } from "node:crypto";

export const flootPublic = true;
export const flootPreviewPublic = true;

export async function handle(request: Request): Promise<Response> {
  const env = process.env as Record<string, string | undefined>;
  const verifyToken = env.WHATSAPP_PROD_VERIFY_TOKEN || env.WHATSAPP_VERIFY_TOKEN || env.WHATSAPP_TEST_VERIFY_TOKEN;
  if (!verifyToken) return new Response("Webhook verification is not configured", { status: 503 });
   10	
   11	  const url = new URL(request.url);
   12	  const mode = url.searchParams.get("hub.mode");
   13	  const token = url.searchParams.get("hub.verify_token");
   14	  const challenge = url.searchParams.get("hub.challenge");
   15	
   16	  if (mode !== "subscribe" || !token || !challenge) {
   17	    return new Response("Bad webhook verification request", { status: 400 });
   18	  }
   19	
   20	  const supplied = Buffer.from(token);
   21	  const expected = Buffer.from(verifyToken);
   22	  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
   23	    return new Response("Forbidden", { status: 403 });
   24	  }
   25	
   26	  return new Response(challenge, {
   27	    status: 200,
   28	    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
   29	  });
   30	}
   31	

