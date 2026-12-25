import superjson from "superjson";
import { ZodError, z } from "zod";
import type { Updateable } from "kysely";
import { db } from "../helpers/db";
import type { SalesEnquiries } from "../helpers/schema";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({
  id: z.string().regex(/^\d+$/),
  status: z.enum(["new", "contacted", "quotation_sent", "negotiation", "won", "lost"]).optional(),
  quotedAmount: z.number().finite().min(0).max(999999999999.99).nullable().optional(),
  salesNotes: z.string().trim().max(3000).nullable().optional(),
  assignedTo: z.number().int().positive().nullable().optional(),
}).refine((input) =>
  input.status !== undefined || input.quotedAmount !== undefined ||
  input.salesNotes !== undefined || input.assignedTo !== undefined,
  "Provide at least one field to update.",
);

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const isAdmin = user.role === "admin" || user.role === "super_admin";
    if (!isAdmin && user.role !== "sales") {
      return new Response(superjson.stringify({ error: "Sales access required." }), { status: 403 });
    }
    const input = schema.parse(superjson.parse(await request.text()));
    if (!isAdmin && input.assignedTo !== undefined) {
      return new Response(superjson.stringify({ error: "Only administrators can assign enquiries." }), { status: 403 });
    }

    if (isAdmin && input.assignedTo !== undefined && input.assignedTo !== null) {
      const assignee = await db.selectFrom("users").select("id")
        .where("id", "=", input.assignedTo).where("role", "=", "sales").executeTakeFirst();
      if (!assignee) {
        return new Response(superjson.stringify({ error: "Choose an active sales user." }), { status: 400 });
      }
    }

    const updated = await db.transaction().execute(async (trx) => {
      const current = await trx.selectFrom("salesEnquiries")
        .select(["id", "assignedTo"]).where("id", "=", input.id).executeTakeFirst();
      if (!current || (!isAdmin && current.assignedTo !== user.id)) return false;

      const changes: Updateable<SalesEnquiries> = { updatedAt: new Date() };
      if (input.status !== undefined) changes.status = input.status;
      if (input.quotedAmount !== undefined) changes.quotedAmount = input.quotedAmount;
      if (input.salesNotes !== undefined) changes.salesNotes = input.salesNotes?.trim() || null;
      if (input.assignedTo !== undefined) changes.assignedTo = input.assignedTo;

      const row = await trx.updateTable("salesEnquiries")
        .set(changes).where("id", "=", input.id).returning("id").executeTakeFirst();
      if (!row) return false;
      await trx.insertInto("auditLogs").values({
        actorId: user.id,
        action: "sales.enquiry.updated",
        entityType: "sales_enquiry",
        entityId: row.id,
        details: {
          status: input.status,
          assignedTo: input.assignedTo,
          quotedAmount: input.quotedAmount,
        },
      }).execute();
      return true;
    });
    if (!updated) {
      return new Response(superjson.stringify({ error: "Enquiry not found or not assigned to your account." }), { status: 404 });
    }
    return new Response(superjson.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return new Response(superjson.stringify({ error: "Please provide a valid enquiry update." }), { status: 400 });
    }
    console.error("Sales enquiry update failed", error instanceof Error ? error.name : "Unknown error");
    return new Response(superjson.stringify({ error: "Unable to update sales enquiry." }), {
      status: getHttpErrorStatus(error, 500),
      headers: { "Content-Type": "application/json" },
    });
  }
}
