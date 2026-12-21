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
    if (task.status === "completed" && !isAdmin) return new Response(superjson.stringify({ error: "This task is awaiting customer confirmation and is locked for engineer updates." }), { status: 409 });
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
      if (existing) return new Response(superjson.stringify({ ok: true, status: "awaiting_customer_confirmation", message: "Customer confirmation is already pending." }), { headers: { "Content-Type": "application/json" } });
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await db.transaction().execute(async trx => {
        await trx.updateTable("tasks").set({ status: "completed", completedAt: new Date() }).where("id", "=", task.id).execute();
        await trx.updateTable("serviceRequests").set({ status: "awaiting_customer_confirmation", customerCompletionStatus: "pending", resolvedAt: null, updatedAt: new Date() }).where("id", "=", requestRow.id).execute();
        if (!requestRow.customerId) throw new Error("The service request is not linked to a customer.");
        await trx.insertInto("serviceCompletionConfirmations").values({ requestId: requestRow.id, taskId: task.id, customerId: requestRow.customerId, tokenHash, status: "pending" }).execute();
        await trx.insertInto("auditLogs").values({ actorId: user.id, action: "task.completed_waiting_customer", entityType: "task", entityId: task.id, details: { requestReference: requestRow.reference, note: input.note || null } }).execute();
      });
      const referer = request.headers.get("referer");
      let baseUrl = "https://softinfotech.floot.app";
      try {
        if (referer) {
          const ref = new URL(referer);
          baseUrl = ref.origin;
          const previewToken = ref.searchParams.get("ptoken");
          const link = new URL("/confirm-completion", baseUrl);
          link.searchParams.set("token", token);
          if (previewToken) link.searchParams.set("ptoken", previewToken);
          baseUrl = link.toString();
        } else {
          const link = new URL("/confirm-completion", baseUrl);
          link.searchParams.set("token", token);
          baseUrl = link.toString();
        }
      } catch {
          baseUrl = `https://softinfotech.floot.app/confirm-completion?token=${token}`;
      }
      const customerMessage = `Soft Information Technology Ltd has marked your service request ${requestRow.reference} (${requestRow.title}) as completed. Please review the work and confirm acceptance or report an issue here: ${baseUrl}`;
      await sendBusinessNotification({ userId: requestRow.userId, phone: requestRow.phone, email: requestRow.email, requestId: requestRow.id, subject: "Please confirm completed Soft Information Technology Ltd work", message: customerMessage });
      const admins = await db.selectFrom("users").select("id").where("role", "in", ["admin", "super_admin"]).execute();
      for (const admin of admins) await sendBusinessNotification({ userId: admin.id, requestId: requestRow.id, subject: "Engineer marked work completed", message: `Engineer ${user.displayName} marked ${requestRow.reference} as completed. Awaiting customer confirmation.` });
      return new Response(superjson.stringify({ ok: true, status: "awaiting_customer_confirmation", message: "Completion notice sent. The request will resolve after customer acceptance." }), { headers: { "Content-Type": "application/json" } });
    }

    const nextStatus = input.status === "verified" ? "resolved" : input.status;
    await db.transaction().execute(async trx => {
      await trx.updateTable("tasks").set({ status: nextStatus, completedAt: nextStatus === "resolved" ? new Date() : null }).where("id", "=", task.id).execute();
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
