import superjson from "superjson";
import { createHash } from "crypto";
import { z } from "zod";
import { db } from "../helpers/db";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";

const schema = z.object({ token: z.string().min(32).max(200), decision: z.enum(["accepted", "rejected"]), feedback: z.string().trim().max(2000).optional() });

export async function handle(request: Request) {
   10	  try {
   11	    const input = schema.parse(superjson.parse(await request.text()));
   12	    const tokenHash = createHash("sha256").update(input.token).digest("hex");
   13	    const confirmation = await db.selectFrom("serviceCompletionConfirmations").selectAll().where("tokenHash", "=", tokenHash).executeTakeFirst();
   14	    if (!confirmation || confirmation.status !== "pending") return new Response(superjson.stringify({ error: "This confirmation link is invalid, expired or has already been used." }), { status: 410, headers: { "Content-Type": "application/json" } });
   15	    const requestRow = await db.selectFrom("serviceRequests as r").leftJoin("customers as c", "c.id", "r.customerId").select(["r.id", "r.reference", "r.title", "c.userId", "c.name as customerName"]).where("r.id", "=", confirmation.requestId).executeTakeFirst();
   16	    if (!requestRow) return new Response(superjson.stringify({ error: "Service request no longer exists." }), { status: 404 });
   17	    await db.transaction().execute(async trx => {
   18	      await trx.updateTable("serviceCompletionConfirmations").set({ status: input.decision, feedback: input.feedback || null, respondedAt: new Date() }).where("id", "=", confirmation.id).where("status", "=", "pending").execute();
   19	      await trx.updateTable("serviceRequests").set({ customerCompletionStatus: input.decision, status: input.decision === "accepted" ? "resolved" : "customer_disputed", resolvedAt: input.decision === "accepted" ? new Date() : null, updatedAt: new Date() }).where("id", "=", confirmation.requestId).execute();
   20	      if (confirmation.taskId) await trx.updateTable("tasks").set({ status: input.decision === "accepted" ? "resolved" : "blocked", completedAt: input.decision === "accepted" ? new Date() : null }).where("id", "=", confirmation.taskId).execute();
   21	      await trx.insertInto("auditLogs").values({ actorId: requestRow.userId ?? null, action: `customer_completion.${input.decision}`, entityType: "service_request", entityId: confirmation.requestId, details: { feedback: input.feedback || null, confirmationId: confirmation.id } }).execute();
   22	    });
   23	    const admins = await db.selectFrom("users").select(["id"]).where("role", "in", ["admin", "super_admin"]).execute();
   24	    const message = input.decision === "accepted"
   25	      ? `Customer ${requestRow.customerName || "customer"} confirmed completion of ${requestRow.reference} — ${requestRow.title}. The request is now Resolved.${input.feedback ? ` Feedback: ${input.feedback}` : ""}`
   26	      : `Customer ${requestRow.customerName || "customer"} did NOT accept completion of ${requestRow.reference} — ${requestRow.title}. The request is flagged for admin review.${input.feedback ? ` Feedback: ${input.feedback}` : ""}`;
   27	    for (const admin of admins) await sendBusinessNotification({ userId: admin.id, requestId: confirmation.requestId, subject: "Customer service completion response", message });
   28	    return new Response(superjson.stringify({ ok: true, decision: input.decision, message: input.decision === "accepted" ? "Thank you. The service request is now marked Resolved." : "Thank you. Your feedback has been sent to the Soft Information Technology Ltd team for review." }), { headers: { "Content-Type": "application/json" } });
   29	  } catch (error) {
   30	    console.error("Customer completion confirmation failed", error);
   31	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to submit your response." }), { status: 400, headers: { "Content-Type": "application/json" } });
   32	  }
   33	}

