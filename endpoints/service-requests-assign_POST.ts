import superjson from "superjson";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const inputSchema = z.object({
  requestId: z.string().regex(/^\d+$/),
  supportUserId: z.coerce.number().int().positive(),
   10	  taskTitle: z.string().trim().min(3).max(180).optional(),
   11	  taskDescription: z.string().trim().max(4000).optional(),
   12	  dueAt: z.string().datetime().optional(),
   13	});
   14	
   15	export async function handle(request: Request) {
   16	  try {
   17	    const { user } = await getServerUserSession(request);
   18	    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403, headers: { "Content-Type": "application/json" } });
   19	    const input = inputSchema.parse(superjson.parse(await request.text()));
   20	    const assignee = await db.selectFrom("users").select(["id", "role"]).where("id", "=", input.supportUserId).executeTakeFirst();
   21	    if (!assignee || assignee.role !== "engineer") return new Response(superjson.stringify({ error: "Choose an engineer account" }), { status: 400, headers: { "Content-Type": "application/json" } });
   22	    const serviceRequest = await db.selectFrom("serviceRequests").select(["id", "reference", "title", "resolutionDueAt", "status", "resolvedAt"]).where("id", "=", input.requestId).executeTakeFirst();
   23	    if (!serviceRequest) return new Response(superjson.stringify({ error: "Service request not found" }), { status: 404, headers: { "Content-Type": "application/json" } });
   24	    if (["resolved", "closed", "verified", "awaiting_customer_confirmation"].includes(serviceRequest.status) || serviceRequest.resolvedAt) return new Response(superjson.stringify({ error: "Resolved requests are locked and cannot be reassigned." }), { status: 409 });
   25	    const task = await db.transaction().execute(async trx => {
   26	      await trx.updateTable("serviceRequests").set({ assignedTo: assignee.id, status: "assigned", updatedAt: new Date() }).where("id", "=", serviceRequest.id).execute();
   27	      const existingTask = await trx.selectFrom("tasks").select(["id"]).where("requestId", "=", serviceRequest.id).where("status", "!=", "resolved").orderBy("createdAt", "desc").executeTakeFirst();
   28	      const values = { title: input.taskTitle ?? serviceRequest.title, description: input.taskDescription ?? null, requestId: serviceRequest.id, assignedTo: assignee.id, createdBy: user.id, dueAt: input.dueAt ? new Date(input.dueAt) : serviceRequest.resolutionDueAt, status: "assigned" };
   29	      const saved = existingTask
   30	        ? await trx.updateTable("tasks").set({ ...values }).where("id", "=", existingTask.id).returning(["id", "title", "status", "dueAt"]).executeTakeFirstOrThrow()
   31	        : await trx.insertInto("tasks").values(values).returning(["id", "title", "status", "dueAt"]).executeTakeFirstOrThrow();
   32	      await trx.insertInto("auditLogs").values({ actorId: user.id, action: "service_request.assigned", entityType: "service_request", entityId: serviceRequest.id, details: { reference: serviceRequest.reference, assignedTo: assignee.id, taskId: saved.id } }).execute();
   33	      return saved;
   34	    });
   35	    return new Response(superjson.stringify({ task: { ...task, id: String(task.id) } }), { status: 201, headers: { "Content-Type": "application/json" } });
   36	  } catch (error) {
   37	    console.error("Service request assignment failed", error);
   38	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to assign service request" }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   39	  }
   40	}
   41	

