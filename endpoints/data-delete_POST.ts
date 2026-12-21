import superjson from "superjson";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { applyBusinessRecordDeletion } from "../helpers/applyBusinessRecordDeletion";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({ entityType: z.enum(["customers", "serviceRequests", "tasks", "contracts", "projects", "assets", "dataSubscriptions", "serviceCategories", "slaPolicies", "serviceInvoices", "serviceInvoiceItems", "serviceReceipts", "businessCosts", "homepageGallery", "taskComments", "projectMilestones", "users"]), entityId: z.string().regex(/^\d+$/), reason: z.string().trim().min(5).max(1000) });

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
    const input = schema.parse(superjson.parse(await request.text()));
    const table = input.entityType as any;
    const current = await (db as any).selectFrom(table).selectAll().where("id", "=", input.entityId).executeTakeFirst();
    if (!current) return new Response(superjson.stringify({ error: "Record not found." }), { status: 404 });
    const beforeData = Object.fromEntries(Object.entries(current).filter(([key]) => !/password|token|secret|hash/i.test(key)));
    if (user.role === "super_admin") {
      const result = await applyBusinessRecordDeletion(input.entityType, input.entityId);
      await db.insertInto("auditLogs").values({ actorId: user.id, action: `record.${result.action}_by_super_admin`, entityType: input.entityType, entityId: input.entityId, details: { before: result.beforeData, reason: input.reason } as any }).execute();
      return new Response(superjson.stringify({ ok: true, status: result.action, message: `Record ${result.action}.` }), { headers: { "Content-Type": "application/json" } });
    }
    const created = await db.insertInto("dataChangeRequests").values({ entityType: input.entityType, entityId: input.entityId, beforeData: beforeData as any, proposedData: { __operation: "delete" } as any, reason: input.reason, requestedBy: user.id, status: "pending" }).returning("id").executeTakeFirstOrThrow();
    await db.insertInto("auditLogs").values({ actorId: user.id, action: "record.delete_requested", entityType: input.entityType, entityId: input.entityId, details: { changeRequestId: created.id, reason: input.reason } }).execute();
    const reviewers = await db.selectFrom("users").select("id").where("role", "=", "super_admin").execute();
    await Promise.allSettled(reviewers.map(reviewer => sendBusinessNotification({ userId: reviewer.id, subject: "Admin approval required: record deletion", message: `Admin ${user.displayName} submitted a deletion request for ${input.entityType} record ${input.entityId}. Request #${created.id} is waiting in Data Approvals.` })));
    return new Response(superjson.stringify({ ok: true, status: "pending_approval", id: String(created.id), message: "Delete request submitted for Super Admin approval." }), { status: 201, headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("Record deletion request failed", error);
    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to process deletion." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
  }
}