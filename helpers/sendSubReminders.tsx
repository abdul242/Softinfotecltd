import { db } from "./db";
import { sendBusinessNotification } from "./sendBusinessNotification";

function lagosDateKey(value: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(value);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
   10	}
   11	
   12	export async function sendSubReminders() {
   13	  const todayKey = lagosDateKey(new Date());
   14	  const start = new Date(`${todayKey}T00:00:00.000Z`);
   15	  const subscriptions = await db.selectFrom("dataSubscriptions as d")
   16	    .leftJoin("customers as c", "d.customerId", "c.id")
   17	    .select(["d.id", "d.bundleName", "d.renewalDate", "d.reminderDays", "c.name as customerName", "c.phone as customerPhone", "c.email as customerEmail", "c.userId as customerUserId"])
   18	    .where("d.active", "=", true)
   19	    .where("d.renewalDate", ">=", start)
   20	    .execute();
   21	
   22	  let processed = 0;
   23	
   24	  for (const sub of subscriptions) {
   25	    const renewal = new Date(sub.renewalDate);
   26	    const renewalKey = lagosDateKey(renewal);
   27	    const daysUntil = Math.round((Date.parse(`${renewalKey}T00:00:00.000Z`) - start.getTime()) / 86400000);
   28	    if (!(sub.reminderDays ?? [7, 3, 1]).includes(daysUntil)) continue;
   29	
   30	    const existing = await db.selectFrom("notificationDispatches")
   31	      .select(["id", "status"])
   32	      .where("subscriptionId", "=", sub.id)
   33	      .where("daysBefore", "=", daysUntil)
   34	      .where("scheduledFor", "=", start)
   35	      .executeTakeFirst();
   36	
   37	    let dispatchId: string | number | bigint | null = null;
   38	    if (existing) {
   39	      if (existing.status !== "failed") continue;
   40	      const retry = await db.updateTable("notificationDispatches")
   41	        .set({ status: "processing", error: null, sentAt: null })
   42	        .where("id", "=", existing.id)
   43	        .where("status", "=", "failed")
   44	        .returning("id").executeTakeFirst();
   45	      dispatchId = retry?.id ?? null;
   46	    } else {
   47	      const claimed = await db.insertInto("notificationDispatches").values({
   48	        subscriptionId: sub.id, daysBefore: daysUntil, scheduledFor: start,
   49	        status: "processing", channel: "whatsapp",
   50	      }).onConflict(oc => oc.columns(["subscriptionId", "daysBefore", "scheduledFor"]).doNothing())
   51	        .returning("id").executeTakeFirst();
   52	      dispatchId = claimed?.id ?? null;
   53	    }
   54	    if (!dispatchId) continue;
   55	
   56	    const message = `Hello ${sub.customerName || "Customer"}, this is a reminder from Soft Information Technology Ltd: your ${sub.bundleName} data subscription is due for renewal in ${daysUntil} day(s), on ${renewal.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos" })}. Please contact us on +2348134947144 for assistance.`;
   57	    let status = "failed";
   58	    let error: string | null = null;
   59	    const delivery = await sendBusinessNotification({
   60	      userId: sub.customerUserId,
   61	      phone: sub.customerPhone,
   62	      email: sub.customerEmail,
   63	      subject: "Subscription renewal reminder",
   64	      message,
   65	    });
   66	    const deliveryValues = Object.values(delivery);
   67	    status = deliveryValues.some(value => value === "sent" || value.startsWith("sent:")) ? "sent" : "failed";
   68	    error = deliveryValues.filter(value => value !== "sent" && !value.startsWith("sent:")).join("; ") || null;
   69	
   70	    await db.updateTable("notificationDispatches")
   71	      .set({ status, channel: "multi_channel", sentAt: status === "sent" ? new Date() : null, error })
   72	      .where("id", "=", dispatchId).execute();
   73	    processed++;
   74	  }
   75	  return { checked: subscriptions.length, processed };
   76	}
   77	

