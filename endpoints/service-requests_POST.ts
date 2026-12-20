import superjson from "superjson";
import { randomUUID } from "crypto";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";
import { schema } from "./service-requests_POST.schema";

export async function handle(request: Request) {
  try {
   10	    const { user } = await getServerUserSession(request);
   11	    const input = schema.parse(superjson.parse(await request.text()));
   12	    const category = await db.selectFrom("serviceCategories").select("id").where("name", "=", input.categoryName).where("active", "=", true).executeTakeFirst();
   13	    if (!category) return new Response(superjson.stringify({ error: "Select an active service category" }), { status: 400 });
   14	    const isAdmin = user.role === "admin" || user.role === "super_admin";
   15	    let customerId: string | number | bigint | null = null;
   16	    if (user.role === "user") {
   17	      let customer = await db.selectFrom("customers").select(["id", "userId"]).where("userId", "=", String(user.id)).executeTakeFirst();
   18	      if (!customer) {
   19	        const existing = await db.selectFrom("customers").select(["id", "userId"]).where("email", "=", user.email).where("userId", "is", null).executeTakeFirst();
   20	        if (existing) { await db.updateTable("customers").set({ userId: user.id, updatedAt: new Date() }).where("id", "=", existing.id).execute(); customer = existing; }
   21	      }
   22	      if (!customer) customer = await db.insertInto("customers").values({ userId: user.id, name: user.displayName, email: user.email }).returning(["id", "userId"]).executeTakeFirst();
   23	      customerId = customer?.id ?? null;
   24	    } else if (isAdmin && input.customerId) {
   25	      const customer = await db.selectFrom("customers").select("id").where("id", "=", input.customerId).executeTakeFirst();
   26	      if (!customer) throw new Error("Select a valid customer.");
   27	      customerId = customer.id;
   28	    }
   29	    let assignedTo: number | string | bigint | null = null;
   30	    if (input.assignedEngineerId) {
   31	      if (!isAdmin) throw new Error("Only Admin or Super Admin can assign an engineer at request creation.");
   32	      const engineer = await db.selectFrom("users").select(["id", "role"]).where("id", "=", Number(input.assignedEngineerId)).executeTakeFirst();
   33	      if (!engineer || engineer.role !== "engineer") throw new Error("Select a valid engineer account.");
   34	      assignedTo = engineer.id;
   35	    }
   36	    const policy = await db.selectFrom("slaPolicies").select(["id", "responseMinutes", "resolutionMinutes"]).where("active", "=", true).where("priority", "=", input.priority).where(eb => eb.or([eb("categoryId", "=", category.id), eb("categoryId", "is", null)])).orderBy("categoryId", "desc").executeTakeFirst();
   37	    const now = new Date();
   38	    const responseDueAt = policy ? new Date(now.getTime() + policy.responseMinutes * 60000) : null;
   39	    const resolutionDueAt = policy ? new Date(now.getTime() + policy.resolutionMinutes * 60000) : null;
   40	    const reference = `SIT-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
   41	    const created = await db.transaction().execute(async trx => {
   42	      const row = await trx.insertInto("serviceRequests").values({ reference, title: input.title, description: input.description ?? null, serviceLocation: input.serviceLocation, priority: input.priority, status: assignedTo ? "assigned" : "new", customerId, createdBy: user.id, categoryId: category.id, assignedTo, slaPolicyId: policy?.id ?? null, responseDueAt, resolutionDueAt }).returning(["id", "reference", "status"]).executeTakeFirstOrThrow();
   43	      if (assignedTo) await trx.insertInto("tasks").values({ title: input.title, description: input.description ?? null, requestId: row.id, assignedTo, createdBy: user.id, dueAt: resolutionDueAt, status: "assigned" }).execute();
   44	      await trx.insertInto("auditLogs").values({ actorId: user.id, action: "service_request.created", entityType: "service_request", entityId: row.id, details: { reference, priority: input.priority, assignedTo } }).execute();
   45	      return row;
   46	    });
   47	    return new Response(superjson.stringify({ id: String(created.id), reference: created.reference, status: created.status }), { status: 201, headers: { "Content-Type": "application/json" } });
   48	  } catch (error) {
   49	    console.error("Service request creation failed", error);
   50	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to create request" }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   51	  }
   52	}
   53	

