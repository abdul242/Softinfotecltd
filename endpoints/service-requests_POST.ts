import superjson from "superjson";
import { randomUUID } from "crypto";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";
import { schema } from "./service-requests_POST.schema";

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role === "sales") {
      return new Response(superjson.stringify({ error: "Sales users must use the commercial enquiry workflow." }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });
    }
    const input = schema.parse(superjson.parse(await request.text()));
    const category = await db.selectFrom("serviceCategories").select("id").where("name", "=", input.categoryName).where("active", "=", true).executeTakeFirst();
    if (!category) return new Response(superjson.stringify({ error: "Select an active service category" }), { status: 400 });
    const isAdmin = user.role === "admin" || user.role === "super_admin";
    let customerId: string | number | bigint | null = null;
    if (user.role === "user") {
      let customer = await db.selectFrom("customers").select(["id", "userId"]).where("userId", "=", String(user.id)).executeTakeFirst();
      if (!customer) {
        const existing = await db.selectFrom("customers").select(["id", "userId"]).where("email", "=", user.email).where("userId", "is", null).executeTakeFirst();
        if (existing) { await db.updateTable("customers").set({ userId: user.id, updatedAt: new Date() }).where("id", "=", existing.id).execute(); customer = existing; }
      }
      if (!customer) customer = await db.insertInto("customers").values({ userId: user.id, name: user.displayName, email: user.email }).returning(["id", "userId"]).executeTakeFirst();
      customerId = customer?.id ?? null;
    } else if (isAdmin && input.customerId) {
      const customer = await db.selectFrom("customers").select("id").where("id", "=", input.customerId).executeTakeFirst();
      if (!customer) throw new Error("Select a valid customer.");
      customerId = customer.id;
    }
    let assignedTo: number | string | bigint | null = null;
    if (input.assignedEngineerId) {
      if (!isAdmin) throw new Error("Only Admin or Super Admin can assign an engineer at request creation.");
      const engineer = await db.selectFrom("users").select(["id", "role"]).where("id", "=", Number(input.assignedEngineerId)).executeTakeFirst();
      if (!engineer || engineer.role !== "engineer") throw new Error("Select a valid engineer account.");
      assignedTo = engineer.id;
    }
    const policy = await db.selectFrom("slaPolicies").select(["id", "responseMinutes", "resolutionMinutes"]).where("active", "=", true).where("priority", "=", input.priority).where(eb => eb.or([eb("categoryId", "=", category.id), eb("categoryId", "is", null)])).orderBy("categoryId", "desc").executeTakeFirst();
    const now = new Date();
    const responseDueAt = policy ? new Date(now.getTime() + policy.responseMinutes * 60000) : null;
    const resolutionDueAt = policy ? new Date(now.getTime() + policy.resolutionMinutes * 60000) : null;
    const reference = `SIT-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const created = await db.transaction().execute(async trx => {
      const row = await trx.insertInto("serviceRequests").values({ reference, title: input.title, description: input.description ?? null, serviceLocation: input.serviceLocation, priority: input.priority, status: assignedTo ? "assigned" : "new", customerId, createdBy: user.id, categoryId: category.id, assignedTo, slaPolicyId: policy?.id ?? null, responseDueAt, resolutionDueAt }).returning(["id", "reference", "status"]).executeTakeFirstOrThrow();
      if (assignedTo) await trx.insertInto("tasks").values({ title: input.title, description: input.description ?? null, requestId: row.id, assignedTo, createdBy: user.id, dueAt: resolutionDueAt, status: "assigned" }).execute();
      await trx.insertInto("auditLogs").values({ actorId: user.id, action: "service_request.created", entityType: "service_request", entityId: row.id, details: { reference, priority: input.priority, assignedTo } }).execute();
      return row;
    });
    return new Response(superjson.stringify({ id: String(created.id), reference: created.reference, status: created.status }), { status: 201, headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("Service request creation failed", error);
    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to create request" }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
  }
}
