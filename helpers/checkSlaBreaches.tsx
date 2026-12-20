import { db } from "./db";
import { sendBusinessNotification } from "./sendBusinessNotification";

export async function checkSlaBreaches() {
  const now = new Date();
  const activeStatuses = ["new", "assigned", "accepted", "in_progress", "blocked"];
  const [requests, administrators] = await Promise.all([
    db.selectFrom("serviceRequests")
      .select(["id", "reference", "title", "assignedTo", "createdBy", "acceptedAt", "responseDueAt", "resolutionDueAt", "status"])
   10	      .where("status", "in", activeStatuses)
   11	      .execute(),
   12	    db.selectFrom("users").select("id").where("role", "in", ["admin", "super_admin"]).execute(),
   13	  ]);
   14	  let alerts = 0;
   15	  let notifications = 0;
   16	  for (const request of requests) {
   17	    const checks = [
   18	      ...(!request.acceptedAt ? [{ type: "response_breached", due: request.responseDueAt }] : []),
   19	      { type: "resolution_breached", due: request.resolutionDueAt },
   20	    ];
   21	    for (const check of checks) {
   22	      if (!check.due || new Date(check.due).getTime() > now.getTime()) continue;
   23	      const event = await db.insertInto("slaAlertEvents")
   24	        .values({ requestId: request.id, alertType: check.type, dueAt: check.due })
   25	        .onConflict((oc) => oc.columns(["requestId", "alertType"]).doNothing())
   26	        .returning("id").executeTakeFirst();
   27	      if (!event) continue;
   28	      const recipients = new Set<string>();
   29	      if (request.assignedTo) recipients.add(String(request.assignedTo));
   30	      if (request.createdBy) recipients.add(String(request.createdBy));
   31	      for (const administrator of administrators) recipients.add(String(administrator.id));
   32	      const label = check.type.replaceAll("_", " ");
   33	      const message = `SLA ${label} for ${request.reference}: ${request.title}. Due ${new Date(check.due).toLocaleString("en-NG")}.`;
   34	      for (const recipient of recipients) {
   35	        await sendBusinessNotification({ userId: recipient, requestId: request.id, subject: `SLA alert: ${request.reference}`, message }).catch(error => console.error("SLA notification failed", error));
   36	        notifications++;
   37	      }
   38	      alerts++;
   39	    }
   40	  }
   41	  return { checked: requests.length, alerts, notifications };
   42	}
   43	

