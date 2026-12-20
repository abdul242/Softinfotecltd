import { db } from "./db";
import { sendEmail } from "@floot/email";
import { sendPushNotifications } from "@floot/push";

type Notice = { userId?: string | number | bigint | null; requestId?: string | number | bigint | null; phone?: string | null; email?: string | null; subject: string; message: string; sensitive?: boolean };

export async function sendBusinessNotification(input: Notice) {
  const user = input.userId ? await db.selectFrom("users").select(["email", "phone"]).where("id", "=", Number(input.userId)).executeTakeFirst() : undefined;
  const phone = (input.phone || user?.phone || "").replace(/[^\d+]/g, "");
   10	  const email = input.email || user?.email || "";
   11	  const results: Record<string, string> = {};
   12	  const env = process.env as Record<string, string | undefined>;
   13	  if (phone && env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID) {
   14	    try {
   15	      const version = env.WHATSAPP_GRAPH_API_VERSION || "v26.0";
   16	      const response = await fetch(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, { method: "POST", headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: phone.replace(/^\+/, ""), type: "text", text: { preview_url: true, body: input.message.slice(0, 4000) } }) });
   17	      const data = await response.json().catch(() => ({}));
   18	      results.whatsapp = response.ok ? "sent" : `failed: ${data?.error?.message || response.status}`;
   19	    } catch (error) { results.whatsapp = `failed: ${error instanceof Error ? error.message : "network error"}`; }
   20	  } else results.whatsapp = "not_configured_or_no_phone";
   21	  if (input.userId) {
   22	    try {
   23	      const subscriptions = await db.selectFrom("pushSubscriptions").select(["id", "identity", "subscription"]).where("userId", "=", String(input.userId)).execute();
   24	      if (subscriptions.length) {
   25	        const sent = await sendPushNotifications(subscriptions.map(row => row.subscription as any), {
   26	          title: input.subject.slice(0, 120),
   27	          body: input.sensitive ? "Your account is ready. Open the portal and check your secure account message for sign-in details." : input.message.slice(0, 240),
   28	          url: "/",
   29	          icon: "/_cdn/static/05fe1c67-a1c7-4a4a-a363-1ea4ccb8e98e-soft-information-technology-logo.png",
   30	          tag: `sit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
   31	          urgency: "high",
   32	          ttl: 86400,
   33	        });
   34	        const gone = subscriptions.filter((_, index) => sent[index]?.gone).map(row => row.id);
   35	        if (gone.length) await db.deleteFrom("pushSubscriptions").where("id", "in", gone).execute();
   36	        const accepted = sent.filter(item => item.success).length;
   37	        results.push = accepted ? `sent:${accepted}/${sent.length}` : `failed: ${sent.find(item => item.error)?.error || "push provider rejected delivery"}`;
   38	      } else results.push = "not_subscribed";
   39	    } catch (error) {
   40	      results.push = `failed: ${error instanceof Error ? error.message : "push delivery error"}`;
   41	    }
   42	  } else results.push = "no_user";
   43	  if (email) {
   44	    try {
   45	      const sender = await db.selectFrom("appSettings").select("value").where("key", "=", "email_from").executeTakeFirst();
   46	      const from = typeof sender?.value === "string" ? sender.value : "";
   47	      if (from) {
   48	        const sent = await sendEmail({ from, to: email, subject: input.subject, text: input.message, html: `<p>${input.message.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")}</p>` });
   49	        results.email = sent.ok ? "sent" : `failed: ${sent.error.message}`;
   50	      } else results.email = "not_configured_sender";
   51	    } catch (error) {
   52	      results.email = `failed: ${error instanceof Error ? error.message : "email delivery error"}`;
   53	    }
   54	  } else results.email = "no_email";
   55	  const delivered = Object.values(results).some(v => v === "sent" || v.startsWith("sent:"));
   56	  await db.insertInto("notificationLogs").values({ userId: input.userId ? String(input.userId) : null, requestId: input.requestId ? String(input.requestId) : null, channel: "whatsapp+email+push", recipient: [phone, email, input.userId ? `user:${input.userId}` : ""].filter(Boolean).join(", ") || null, message: input.sensitive ? "Sensitive onboarding notification sent; message content redacted." : input.message, status: delivered ? "sent" : "not_sent", sentAt: delivered ? new Date() : null, error: Object.entries(results).filter(([, v]) => v !== "sent" && !v.startsWith("sent:")).map(([k, v]) => `${k}: ${v}`).join("; ") || null }).execute();
   57	  return results;
   58	}

