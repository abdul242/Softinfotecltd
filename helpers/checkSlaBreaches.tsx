import { db } from "./db";
import { sendBusinessNotification } from "./sendBusinessNotification";

export async function checkSlaBreaches() {
  const now = new Date();
  const activeStatuses = ["new", "assigned", "accepted", "in_progress", "blocked"];
  const [requests, administrators] = await Promise.all([
    db.selectFrom("serviceRequests")
      .select(["id", "reference", "title", "assignedTo", "createdBy", "acceptedAt", "responseDueAt", "resolutionDueAt", "status"])
      .where("status", "in", activeStatuses)
      .execute(),
    db.selectFrom("users").select("id").where("role", "in", ["admin", "super_admin"]).execute(),
  ]);
  let alerts = 0;
  let notifications = 0;
  for (const request of requests) {
    const checks = [
      ...(!request.acceptedAt ? [{ type: "response_breached", due: request.responseDueAt }] : []),
      { type: "resolution_breached", due: request.resolutionDueAt },
    ];
    for (const check of checks) {
      if (!check.due || new Date(check.due).getTime() > now.getTime()) continue;
      const event = await db.insertInto("slaAlertEvents")
        .values({ requestId: request.id, alertType: check.type, dueAt: check.due })
        .onConflict((oc) => oc.columns(["requestId", "alertType"]).doNothing())
        .returning("id").executeTakeFirst();
      if (!event) continue;
      const recipients = new Set<string>();
      if (request.assignedTo) recipients.add(String(request.assignedTo));
      if (request.createdBy) recipients.add(String(request.createdBy));
      for (const administrator of administrators) recipients.add(String(administrator.id));
      const label = check.type.replaceAll("_", " ");
      const message = `SLA ${label} for ${request.reference}: ${request.title}. Due ${new Date(check.due).toLocaleString("en-NG")}.`;
      for (const recipient of recipients) {
        await sendBusinessNotification({ userId: recipient, requestId: request.id, subject: `SLA alert: ${request.reference}`, message }).catch(error => console.error("SLA notification failed", error));
        notifications++;
      }
      alerts++;
    }
  }
  return { checked: requests.length, alerts, notifications };
}
