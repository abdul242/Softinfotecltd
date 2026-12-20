import superjson from "superjson";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { applyBusinessRecordDeletion } from "../helpers/applyBusinessRecordDeletion";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({ entityType: z.enum(["customers", "serviceRequests", "tasks", "contracts", "projects", "assets", "dataSubscriptions", "serviceCategories", "slaPolicies", "serviceInvoices", "serviceInvoiceItems", "serviceReceipts", "businessCosts", "homepageGallery", "taskComments", "projectMilestones", "users"]), entityId: z.string().regex(/^\d+$/), reason: z.string().trim().min(5).max(1000) });
   10	
   11	export async function handle(request: Request) {
   12	  try {
   13	    const { user } = await getServerUserSession(request);
   14	    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
   15	    const input = schema.parse(superjson.parse(await request.text()));
   16	    const table = input.entityType as any;
   17	    const current = await (db as any).selectFrom(table).selectAll().where("id", "=", input.entityId).executeTakeFirst();
   18	    if (!current) return new Response(superjson.stringify({ error: "Record not found." }), { status: 404 });
   19	    const beforeData = Object.fromEntries(Object.entries(current).filter(([key]) => !/password|token|secret|hash/i.test(key)));
   20	    if (user.role === "super_admin") {
   21	      const result = await applyBusinessRecordDeletion(input.entityType, input.entityId);
   22	      await db.insertInto("auditLogs").values({ actorId: user.id, action: `record.${result.action}_by_super_admin`, entityType: input.entityType, entityId: input.entityId, details: { before: result.beforeData, reason: input.reason } as any }).execute();
   23	      return new Response(superjson.stringify({ ok: true, status: result.action, message: `Record ${result.action}.` }), { headers: { "Content-Type": "application/json" } });
   24	    }
   25	    const created = await db.insertInto("dataChangeRequests").values({ entityType: input.entityType, entityId: input.entityId, beforeData: beforeData as any, proposedData: { __operation: "delete" } as any, reason: input.reason, requestedBy: user.id, status: "pending" }).returning("id").executeTakeFirstOrThrow();
   26	    await db.insertInto("auditLogs").values({ actorId: user.id, action: "record.delete_requested", entityType: input.entityType, entityId: input.entityId, details: { changeRequestId: created.id, reason: input.reason } }).execute();
   27	    const reviewers = await db.selectFrom("users").select("id").where("role", "=", "super_admin").execute();
   28	    await Promise.allSettled(reviewers.map(reviewer => sendBusinessNotification({ userId: reviewer.id, subject: "Admin approval required: record deletion", message: `Admin ${user.displayName} submitted a deletion request for ${input.entityType} record ${input.entityId}. Request #${created.id} is waiting in Data Approvals.` })));
   29	    return new Response(superjson.stringify({ ok: true, status: "pending_approval", id: String(created.id), message: "Delete request submitted for Super Admin approval." }), { status: 201, headers: { "Content-Type": "application/json" } });
   30	  } catch (error) {
   31	    console.error("Record deletion request failed", error);
   32	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to process deletion." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   33	  }
   34	}