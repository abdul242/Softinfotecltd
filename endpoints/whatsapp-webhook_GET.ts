import { createHmac, timingSafeEqual } from "node:crypto";

export const flootPublic = true;
export const flootPreviewPublic = true;

export async function handle(request: Request): Promise<Response> {
  const env = process.env as Record<string, string | undefined>;
  const verifyToken = env.WHATSAPP_PROD_VERIFY_TOKEN || env.WHATSAPP_VERIFY_TOKEN || env.WHATSAPP_TEST_VERIFY_TOKEN;
  if (!verifyToken) return new Response("Webhook verification is not configured", { status: 503 });

  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode !== "subscribe" || !token || !challenge) {
    return new Response("Bad webhook verification request", { status: 400 });
  }

  const supplied = Buffer.from(token);
  const expected = Buffer.from(verifyToken);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return new Response("Forbidden", { status: 403 });
  }

  return new Response(challenge, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
