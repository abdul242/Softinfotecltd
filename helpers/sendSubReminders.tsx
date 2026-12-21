import { db } from "./db";
import { sendBusinessNotification } from "./sendBusinessNotification";

function lagosDateKey(value: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(value);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export async function sendSubReminders() {
  const todayKey = lagosDateKey(new Date());
  const start = new Date(`${todayKey}T00:00:00.000Z`);
  const subscriptions = await db.selectFrom("dataSubscriptions as d")
    .leftJoin("customers as c", "d.customerId", "c.id")
    .select(["d.id", "d.bundleName", "d.renewalDate", "d.reminderDays", "c.name as customerName", "c.phone as customerPhone", "c.email as customerEmail", "c.userId as customerUserId"])
    .where("d.active", "=", true)
    .where("d.renewalDate", ">=", start)
    .execute();

  let processed = 0;

  for (const sub of subscriptions) {
    const renewal = new Date(sub.renewalDate);
    const renewalKey = lagosDateKey(renewal);
    const daysUntil = Math.round((Date.parse(`${renewalKey}T00:00:00.000Z`) - start.getTime()) / 86400000);
    if (!(sub.reminderDays ?? [7, 3, 1]).includes(daysUntil)) continue;

    const existing = await db.selectFrom("notificationDispatches")
      .select(["id", "status"])
      .where("subscriptionId", "=", sub.id)
      .where("daysBefore", "=", daysUntil)
      .where("scheduledFor", "=", start)
      .executeTakeFirst();

    let dispatchId: string | number | bigint | null = null;
    if (existing) {
      if (existing.status !== "failed") continue;
      const retry = await db.updateTable("notificationDispatches")
        .set({ status: "processing", error: null, sentAt: null })
        .where("id", "=", existing.id)
        .where("status", "=", "failed")
        .returning("id").executeTakeFirst();
      dispatchId = retry?.id ?? null;
    } else {
      const claimed = await db.insertInto("notificationDispatches").values({
        subscriptionId: sub.id, daysBefore: daysUntil, scheduledFor: start,
        status: "processing", channel: "whatsapp",
      }).onConflict(oc => oc.columns(["subscriptionId", "daysBefore", "scheduledFor"]).doNothing())
        .returning("id").executeTakeFirst();
      dispatchId = claimed?.id ?? null;
    }
    if (!dispatchId) continue;

    const message = `Hello ${sub.customerName || "Customer"}, this is a reminder from Soft Information Technology Ltd: your ${sub.bundleName} data subscription is due for renewal in ${daysUntil} day(s), on ${renewal.toLocaleDateString("en-NG", { timeZone: "Africa/Lagos" })}. Please contact us on +2348134947144 for assistance.`;
    let status = "failed";
    let error: string | null = null;
    const delivery = await sendBusinessNotification({
      userId: sub.customerUserId,
      phone: sub.customerPhone,
      email: sub.customerEmail,
      subject: "Subscription renewal reminder",
      message,
    });
    const deliveryValues = Object.values(delivery);
    status = deliveryValues.some(value => value === "sent" || value.startsWith("sent:")) ? "sent" : "failed";
    error = deliveryValues.filter(value => value !== "sent" && !value.startsWith("sent:")).join("; ") || null;

    await db.updateTable("notificationDispatches")
      .set({ status, channel: "multi_channel", sentAt: status === "sent" ? new Date() : null, error })
      .where("id", "=", dispatchId).execute();
    processed++;
  }
  return { checked: subscriptions.length, processed };
}
