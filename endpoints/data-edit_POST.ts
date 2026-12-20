import superjson from "superjson";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { applyBusinessRecordChange } from "../helpers/applyBusinessRecordChange";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({ entityType: z.enum(["customers", "serviceRequests", "contracts", "projects", "assets", "dataSubscriptions", "serviceCategories", "serviceInvoices", "businessCosts", "homepageGallery", "users", "tasks", "slaPolicies", "taskComments", "projectMilestones", "serviceInvoiceItems", "serviceReceipts", "appSettings"]), entityId: z.string().regex(/^\d+$/), changes: z.record(z.string(), z.unknown()), reason: z.string().trim().min(5).max(1000) });
   10	
   11	export async function handle(request: Request) {
   12	  try {
   13	    const { user } = await getServerUserSession(request);
   14	    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
   15	    const input = schema.parse(superjson.parse(await request.text()));
   16	    const preview = await applyBusinessRecordChange(input.entityType, input.entityId, input.changes, false);
   17	    if (user.role === "super_admin") {
   18	      await applyBusinessRecordChange(input.entityType, input.entityId, input.changes, true);
   19	      await db.insertInto("auditLogs").values({ actorId: user.id, action: "record.edited_by_super_admin", entityType: input.entityType, entityId: input.entityId, details: { before: preview.beforeData, after: preview.proposedData, reason: input.reason } as any }).execute();
   20	      return new Response(superjson.stringify({ ok: true, status: "applied", message: "Record updated." }), { headers: { "Content-Type": "application/json" } });
   21	    }
   22	    const created = await db.insertInto("dataChangeRequests").values({ entityType: input.entityType, entityId: input.entityId, beforeData: preview.beforeData as any, proposedData: preview.proposedData as any, reason: input.reason, requestedBy: user.id, status: "pending" }).returning("id").executeTakeFirstOrThrow();
   23	    await db.insertInto("auditLogs").values({ actorId: user.id, action: "record.edit_requested", entityType: input.entityType, entityId: input.entityId, details: { changeRequestId: created.id, reason: input.reason } }).execute();
   24	    const reviewers = await db.selectFrom("users").select("id").where("role", "=", "super_admin").execute();
   25	    await Promise.allSettled(reviewers.map(reviewer => sendBusinessNotification({ userId: reviewer.id, subject: "Admin approval required: record edit", message: `Admin ${user.displayName} submitted an edit request for ${input.entityType} record ${input.entityId}. Request #${created.id} is waiting in Data Approvals.` })));
   26	    return new Response(superjson.stringify({ ok: true, status: "pending_approval", id: String(created.id), message: "Your change request has been submitted for Super Admin approval." }), { status: 201, headers: { "Content-Type": "application/json" } });
   27	  } catch (error) {
   28	    console.error("Record edit request failed", error);
   29	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to submit record changes." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   30	  }
   31	}

