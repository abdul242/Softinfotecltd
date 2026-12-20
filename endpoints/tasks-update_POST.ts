import superjson from "superjson";
import { createHash, randomBytes } from "crypto";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({
   10	  taskId: z.string().regex(/^\d+$/),
   11	  status: z.enum(["accepted", "in_progress", "blocked", "completed", "verified"]),
   12	  note: z.string().trim().max(2000).optional(),
   13	});
   14	
   15	export async function handle(request: Request) {
   16	  try {
   17	    const { user } = await getServerUserSession(request);
   18	    const input = schema.parse(superjson.parse(await request.text()));
   19	    const task = await db.selectFrom("tasks").select(["id", "assignedTo", "requestId", "status", "title"]).where("id", "=", input.taskId).executeTakeFirst();
   20	    if (!task) return new Response(superjson.stringify({ error: "Task not found" }), { status: 404, headers: { "Content-Type": "application/json" } });
   21	    const isAdmin = user.role === "admin" || user.role === "super_admin";
   22	    if (task.status === "completed" && !isAdmin) return new Response(superjson.stringify({ error: "This task is awaiting customer confirmation and is locked for engineer updates." }), { status: 409 });
   23	    if ((user.role === "engineer" || user.role === "support") && String(task.assignedTo) !== String(user.id)) return new Response(superjson.stringify({ error: "You can only update tasks assigned to you" }), { status: 403 });
   24	    if (!isAdmin && user.role !== "engineer" && user.role !== "support") return new Response(superjson.stringify({ error: "Internal staff access required" }), { status: 403 });
   25	    if (task.status === "resolved") return new Response(superjson.stringify({ error: "Resolved tasks are locked. Reopen through an authorised admin change request." }), { status: 409 });
   26	    if (input.status === "verified" && !isAdmin) return new Response(superjson.stringify({ error: "Only administrators can apply a manual resolution override." }), { status: 403 });
   27	
   28	    if (input.status === "completed" && task.requestId) {
   29	      const requestRow = await db.selectFrom("serviceRequests as r").leftJoin("customers as c", "c.id", "r.customerId")
   30	        .select(["r.id", "r.reference", "r.title", "c.id as customerId", "c.userId", "c.name as customerName", "c.phone", "c.email"])
   31	        .where("r.id", "=", task.requestId).executeTakeFirst();
   32	      if (!requestRow) throw new Error("The linked service request could not be found.");
   33	      const existing = await db.selectFrom("serviceCompletionConfirmations").select("id").where("requestId", "=", requestRow.id).where("status", "=", "pending").executeTakeFirst();
   34	      if (existing) return new Response(superjson.stringify({ ok: true, status: "awaiting_customer_confirmation", message: "Customer confirmation is already pending." }), { headers: { "Content-Type": "application/json" } });
   35	      const token = randomBytes(32).toString("hex");
   36	      const tokenHash = createHash("sha256").update(token).digest("hex");
   37	      await db.transaction().execute(async trx => {
   38	        await trx.updateTable("tasks").set({ status: "completed", completedAt: new Date() }).where("id", "=", task.id).execute();
   39	        await trx.updateTable("serviceRequests").set({ status: "awaiting_customer_confirmation", customerCompletionStatus: "pending", resolvedAt: null, updatedAt: new Date() }).where("id", "=", requestRow.id).execute();
   40	        if (!requestRow.customerId) throw new Error("The service request is not linked to a customer.");
   41	        await trx.insertInto("serviceCompletionConfirmations").values({ requestId: requestRow.id, taskId: task.id, customerId: requestRow.customerId, tokenHash, status: "pending" }).execute();
   42	        await trx.insertInto("auditLogs").values({ actorId: user.id, action: "task.completed_waiting_customer", entityType: "task", entityId: task.id, details: { requestReference: requestRow.reference, note: input.note || null } }).execute();
   43	      });
   44	      const referer = request.headers.get("referer");
   45	      let baseUrl = "https://softinfotech.floot.app";
   46	      try {
   47	        if (referer) {
   48	          const ref = new URL(referer);
   49	          baseUrl = ref.origin;
   50	          const previewToken = ref.searchParams.get("ptoken");
   51	          const link = new URL("/confirm-completion", baseUrl);
   52	          link.searchParams.set("token", token);
   53	          if (previewToken) link.searchParams.set("ptoken", previewToken);
   54	          baseUrl = link.toString();
   55	        } else {
   56	          const link = new URL("/confirm-completion", baseUrl);
   57	          link.searchParams.set("token", token);
   58	          baseUrl = link.toString();
   59	        }
   60	      } catch {
   61	          baseUrl = `https://softinfotech.floot.app/confirm-completion?token=${token}`;
   62	      }
   63	      const customerMessage = `Soft Information Technology Ltd has marked your service request ${requestRow.reference} (${requestRow.title}) as completed. Please review the work and confirm acceptance or report an issue here: ${baseUrl}`;
   64	      await sendBusinessNotification({ userId: requestRow.userId, phone: requestRow.phone, email: requestRow.email, requestId: requestRow.id, subject: "Please confirm completed Soft Information Technology Ltd work", message: customerMessage });
   65	      const admins = await db.selectFrom("users").select("id").where("role", "in", ["admin", "super_admin"]).execute();
   66	      for (const admin of admins) await sendBusinessNotification({ userId: admin.id, requestId: requestRow.id, subject: "Engineer marked work completed", message: `Engineer ${user.displayName} marked ${requestRow.reference} as completed. Awaiting customer confirmation.` });
   67	      return new Response(superjson.stringify({ ok: true, status: "awaiting_customer_confirmation", message: "Completion notice sent. The request will resolve after customer acceptance." }), { headers: { "Content-Type": "application/json" } });
   68	    }
   69	
   70	    const nextStatus = input.status === "verified" ? "resolved" : input.status;
   71	    await db.transaction().execute(async trx => {
   72	      await trx.updateTable("tasks").set({ status: nextStatus, completedAt: nextStatus === "resolved" ? new Date() : null }).where("id", "=", task.id).execute();
   73	      if (task.requestId) {
   74	        const requestStatus = nextStatus === "resolved" ? "resolved" : nextStatus;
   75	        await trx.updateTable("serviceRequests").set({ status: requestStatus, resolvedAt: nextStatus === "resolved" ? new Date() : null, updatedAt: new Date() }).where("id", "=", task.requestId).execute();
   76	      }
   77	      await trx.insertInto("auditLogs").values({ actorId: user.id, action: "task.status_updated", entityType: "task", entityId: task.id, details: { status: nextStatus, note: input.note ?? null } }).execute();
   78	    });
   79	    return new Response(superjson.stringify({ ok: true, status: nextStatus }), { headers: { "Content-Type": "application/json" } });
   80	  } catch (error) {
   81	    console.error("Task update failed", error);
   82	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to update task" }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   83	  }
   84	}
   85	

