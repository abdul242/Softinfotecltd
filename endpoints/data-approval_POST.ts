import superjson from "superjson";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { applyBusinessRecordChange } from "../helpers/applyBusinessRecordChange";
import { applyBusinessRecordDeletion } from "../helpers/applyBusinessRecordDeletion";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";
import { getHttpErrorStatus } from "../helpers/httpErrors";

   10	const schema = z.object({ requestId: z.string().regex(/^\d+$/), decision: z.enum(["approve", "reject"]), reviewNote: z.string().trim().max(1000).optional() }).superRefine((value, context) => {
   11	  if (value.decision === "reject" && (!value.reviewNote || value.reviewNote.length < 5)) context.addIssue({ code: "custom", path: ["reviewNote"], message: "A rejection reason of at least 5 characters is required." });
   12	});
   13	
   14	export async function handle(request: Request) {
   15	  try {
   16	    const { user } = await getServerUserSession(request);
   17	    if (user.role !== "super_admin") return new Response(superjson.stringify({ error: "Only a Super Admin can approve or reject data changes." }), { status: 403 });
   18	    const input = schema.parse(superjson.parse(await request.text()));
   19	    const change = await db.selectFrom("dataChangeRequests").selectAll().where("id", "=", input.requestId).executeTakeFirst();
   20	    if (!change || change.status !== "pending") return new Response(superjson.stringify({ error: "This change request is no longer pending." }), { status: 409 });
   21	    const operation = (change.proposedData as Record<string, unknown>)?.__operation;
   22	    if (input.decision === "approve") {
   23	      const proposed = change.proposedData as Record<string, unknown>;
   24	      if (proposed?.__operation === "delete") {
   25	        const deleted = await applyBusinessRecordDeletion(change.entityType, String(change.entityId));
   26	        proposed.__result = deleted.action;
   27	      } else {
   28	        if (change.entityType === "users" && String(change.entityId) === "1") throw new Error("The primary Super Admin account is protected.");
   29	        await applyBusinessRecordChange(change.entityType, String(change.entityId), proposed, true);
   30	      }
   31	    }
   32	    await db.updateTable("dataChangeRequests").set({ status: input.decision === "approve" ? "approved" : "rejected", approvedBy: user.id, reviewedAt: new Date() }).where("id", "=", change.id).where("status", "=", "pending").execute();
   33	    await db.insertInto("auditLogs").values({ actorId: user.id, action: operation === "delete" ? (input.decision === "approve" ? "record.delete_approved" : "record.delete_rejected") : (input.decision === "approve" ? "record.edit_approved" : "record.edit_rejected"), entityType: change.entityType, entityId: change.entityId, details: { changeRequestId: change.id, requestedBy: change.requestedBy, reviewNote: input.reviewNote || null, proposedData: change.proposedData } }).execute();
   34	    const requester = await db.selectFrom("users").select("id").where("id", "=", Number(change.requestedBy)).executeTakeFirst();
   35	    if (requester) await sendBusinessNotification({ userId: requester.id, subject: `Your data change request was ${input.decision === "approve" ? "approved" : "rejected"}`, message: `Your ${operation === "delete" ? "deletion" : "edit"} request #${change.id} for ${change.entityType} record ${change.entityId} was ${input.decision === "approve" ? "approved" : "rejected"} by Super Admin.${input.reviewNote ? ` Review note: ${input.reviewNote}` : ""}` }).catch(error => console.error("Approval notification failed", error));
   36	    return new Response(superjson.stringify({ ok: true, status: input.decision === "approve" ? "approved" : "rejected" }), { headers: { "Content-Type": "application/json" } });
   37	  } catch (error) {
   38	    console.error("Data change review failed", error);
   39	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to review change request." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   40	  }
   41	}

