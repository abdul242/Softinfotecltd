import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const isAdmin = user.role === "admin" || user.role === "super_admin";
    if (!isAdmin && user.role !== "sales") {
      return new Response(superjson.stringify({ error: "Sales access required." }), { status: 403 });
    }

    let enquiryQuery = db
      .selectFrom("salesEnquiries as e")
      .leftJoin("products as p", "p.id", "e.productId")
      .leftJoin("productCategories as c", "c.id", "e.categoryId")
      .leftJoin("solutionServices as s", "s.id", "e.serviceId")
      .leftJoin("users as u", "u.id", "e.assignedTo")
      .select([
        "e.id", "e.reference", "e.contactName", "e.phone", "e.email", "e.organization",
        "e.interestType", "e.interestLabel", "e.productId", "p.name as productName",
        "e.categoryId", "c.name as categoryName", "e.serviceId", "s.name as serviceName",
        "e.requirements", "e.preferredContactMethod", "e.status", "e.quotedAmount",
        "e.salesNotes", "e.assignedTo", "u.displayName as assigneeName",
        "e.createdAt", "e.updatedAt",
      ])
      .orderBy("e.createdAt", "desc")
      .limit(500);
    let countQuery = db
      .selectFrom("salesEnquiries")
      .select(["status", db.fn.countAll<number>().as("count")])
      .groupBy("status");
    if (!isAdmin) {
      enquiryQuery = enquiryQuery.where("e.assignedTo", "=", user.id);
      countQuery = countQuery.where("assignedTo", "=", user.id);
    }

    const [rows, counts, salesStaff] = await Promise.all([
      enquiryQuery.execute(),
      countQuery.execute(),
      isAdmin
        ? db.selectFrom("users").select(["id", "displayName", "email"])
          .where("role", "=", "sales").orderBy("displayName").execute()
        : Promise.resolve([]),
    ]);
    const totals = counts.reduce((result, row) => {
      result[row.status] = Number(row.count);
      result.total += Number(row.count);
      return result;
    }, { total: 0 } as Record<string, number>);
    const won = totals.won ?? 0;

    return new Response(superjson.stringify({
      enquiries: rows.map((row) => ({
        ...row,
        id: String(row.id),
        productId: row.productId === null ? null : String(row.productId),
        categoryId: row.categoryId === null ? null : String(row.categoryId),
        serviceId: row.serviceId === null ? null : String(row.serviceId),
        quotedAmount: row.quotedAmount === null ? null : String(row.quotedAmount),
        assignedTo: row.assignedTo === null ? null : Number(row.assignedTo),
      })),
      salesStaff,
      summary: {
        ...totals,
        conversionRate: totals.total === 0 ? 0 : Math.round((won / totals.total) * 100),
      },
    }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Sales enquiries unavailable", error instanceof Error ? error.name : "Unknown error");
    return new Response(superjson.stringify({ error: "Unable to load sales enquiries." }), {
      status: getHttpErrorStatus(error, 500),
      headers: { "Content-Type": "application/json" },
    });
  }
}
