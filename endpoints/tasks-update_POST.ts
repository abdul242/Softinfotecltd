import superjson from "superjson";
import { createHash, randomBytes } from "crypto";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({
  taskId: z.string().regex(/^\d+$/),
  status: z.enum(["accepted", "in_progress", "blocked", "completed", "verified"]),
  note: z.string().trim().max(2000).optional(),
});

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const input = schema.parse(superjson.parse(await request.text()));
    const task = await db.selectFrom("tasks").select(["id", "assignedTo", "requestId", "status", "title"]).where("id", "=", input.taskId).executeTakeFirst();
    if (!task) return new Response(superjson.stringify({ error: "Task not found" }), { status: 404, headers: { "Content-Type": "application/json" } });
    const isAdmin = user.role === "admin" || user.role === "super_admin";
    if (task.status === "completed" && !isAdmin && input.status !== "completed") return new Response(superjson.stringify({ error: "This task is awaiting customer confirmation and is locked for engineer updates." }), { status: 409 });
    if ((user.role === "engineer" || user.role === "support") && String(task.assignedTo) !== String(user.id)) return new Response(superjson.stringify({ error: "You can only update tasks assigned to you" }), { status: 403 });
    if (!isAdmin && user.role !== "engineer" && user.role !== "support") return new Response(superjson.stringify({ error: "Internal staff access required" }), { status: 403 });
    if (task.status === "resolved") return new Response(superjson.stringify({ error: "Resolved tasks are locked. Reopen through an authorised admin change request." }), { status: 409 });
    if (input.status === "verified" && !isAdmin) return new Response(superjson.stringify({ error: "Only administrators can apply a manual resolution override." }), { status: 403 });

    if (input.status === "completed" && task.requestId) {
      const requestRow = await db.selectFrom("serviceRequests as r").leftJoin("customers as c", "c.id", "r.customerId")
        .select(["r.id", "r.reference", "r.title", "c.id as customerId", "c.userId", "c.name as customerName", "c.phone", "c.email"])
        .where("r.id", "=", task.requestId).executeTakeFirst();
      if (!requestRow) throw new Error("The linked service request could not be found.");
      const existing = await db.selectFrom("serviceCompletionConfirmations").select("id").where("requestId", "=", requestRow.id).where("status", "=", "pending").executeTakeFirst();
      const previousNotice = existing
        ? await db.selectFrom("notificationLogs").select("status").where("requestId", "=", requestRow.id)
          .where("message", "like", "%Please review the work and confirm acceptance%")
          .orderBy("createdAt", "desc").executeTakeFirst()
        : undefined;
      if (existing && previousNotice?.status === "sent") {
        return new Response(superjson.stringify({
          ok: true,
          status: "awaiting_customer_confirmation",
          notificationStatus: "sent",
          message: "Customer confirmation is already pending and a notification was accepted for delivery.",
        }), { headers: { "Content-Type": "application/json" } });
      }
      const retryingNotice = Boolean(existing);
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await db.transaction().execute(async trx => {
        await trx.updateTable("tasks").set({ status: "completed", completedAt: new Date() }).where("id", "=", task.id).execute();
        await trx.updateTable("serviceRequests").set({ status: "awaiting_customer_confirmation", customerCompletionStatus: "pending", resolvedAt: null, updatedAt: new Date() }).where("id", "=", requestRow.id).execute();
        if (!requestRow.customerId) throw new Error("The service request is not linked to a customer.");
        if (existing) {
          await trx.updateTable("serviceCompletionConfirmations").set({ tokenHash }).where("id", "=", existing.id).where("status", "=", "pending").execute();
        } else {
          await trx.insertInto("serviceCompletionConfirmations").values({ requestId: requestRow.id, taskId: task.id, customerId: requestRow.customerId, tokenHash, status: "pending" }).execute();
        }
        await trx.insertInto("auditLogs").values({ actorId: user.id, action: retryingNotice ? "task.completion_notice_retried" : "task.completed_waiting_customer", entityType: "task", entityId: task.id, details: { requestReference: requestRow.reference, note: input.note || null } }).execute();
      });
      const appOrigin = "https://softinfotech.floot.app";
      const completionLink = new URL("/confirm-completion", appOrigin);
      completionLink.searchParams.set("token", token);
      const referer = request.headers.get("referer");
      if (referer) {
        try {
          const ref = new URL(referer);
          if (ref.origin === appOrigin) {
            const previewToken = ref.searchParams.get("ptoken");
            if (previewToken) completionLink.searchParams.set("ptoken", previewToken);
          }
        } catch {
          // Ignore malformed referers; use the configured application origin.
        }
      }
      const customerMessage = `Soft Information Technology Ltd has marked your service request ${requestRow.reference} (${requestRow.title}) as completed. Please review the work and confirm acceptance or report an issue here: ${completionLink.toString()}`;
      const customerDelivery = await sendBusinessNotification({
        userId: requestRow.userId,
        phone: requestRow.phone,
        email: requestRow.email,
        requestId: requestRow.id,
        subject: "Please confirm completed Soft Information Technology Ltd work",
        message: customerMessage,
        url: completionLink.toString(),
      });
      const deliveredChannels = Object.entries(customerDelivery)
        .filter(([, result]) => result === "sent" || result.startsWith("sent:"))
        .map(([channel]) => channel);
      const failedChannels = Object.entries(customerDelivery)
        .filter(([, result]) => result !== "sent" && !result.startsWith("sent:"))
        .map(([channel]) => channel);
      const admins = await db.selectFrom("users").select("id").where("role", "in", ["admin", "super_admin"]).execute();
      for (const admin of admins) await sendBusinessNotification({ userId: admin.id, requestId: requestRow.id, subject: "Engineer marked work completed", message: `Engineer ${user.displayName} marked ${requestRow.reference} as completed. Awaiting customer confirmation.` });
      const notificationStatus = deliveredChannels.length ? failedChannels.length ? "partial" : "sent" : "failed";
      const message = deliveredChannels.length
        ? `Customer confirmation ${retryingNotice ? "re-sent" : "sent"} via ${deliveredChannels.join(", ")}.${failedChannels.length ? ` Failed channels: ${failedChannels.join(", ")}.` : ""} The request will resolve after customer acceptance.`
        : "Task marked completed, but no notification channel accepted delivery. Check the customer's contact details and notification configuration. If the customer has a linked portal account, the confirmation is also available in Notifications.";
      return new Response(superjson.stringify({
        ok: true,
        status: "awaiting_customer_confirmation",
        notificationStatus,
        notificationResults: customerDelivery,
        message,
      }), { headers: { "Content-Type": "application/json" } });
    }

    const nextStatus = input.status === "verified" ? "resolved" : input.status;
    await db.transaction().execute(async trx => {
      await trx.updateTable("tasks").set({ status: nextStatus, completedAt: nextStatus === "completed" || nextStatus === "resolved" ? new Date() : null }).where("id", "=", task.id).execute();
      if (task.requestId) {
        const requestStatus = nextStatus === "resolved" ? "resolved" : nextStatus;
        await trx.updateTable("serviceRequests").set({ status: requestStatus, resolvedAt: nextStatus === "resolved" ? new Date() : null, updatedAt: new Date() }).where("id", "=", task.requestId).execute();
      }
      await trx.insertInto("auditLogs").values({ actorId: user.id, action: "task.status_updated", entityType: "task", entityId: task.id, details: { status: nextStatus, note: input.note ?? null } }).execute();
    });
    return new Response(superjson.stringify({ ok: true, status: nextStatus }), { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("Task update failed", error);
    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to update task" }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
  }
}
