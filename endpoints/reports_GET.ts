import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
    const [customers, staff, invoiceTotals, receipts, costs, invoices, receiptRows, costRows] = await Promise.all([
   10	      db.selectFrom("customers").select(db.fn.countAll<number>().as("count")).executeTakeFirst(),
   11	      db.selectFrom("users").select(db.fn.countAll<number>().as("count")).where("role", "in", ["engineer", "support"]).executeTakeFirst(),
   12	      db.selectFrom("serviceInvoices").select(db.fn.sum("totalAmount").as("total")).executeTakeFirst(),
   13	      db.selectFrom("serviceReceipts").select(db.fn.sum("amountPaid").as("total")).executeTakeFirst(),
   14	      db.selectFrom("businessCosts").select(db.fn.sum("amount").as("total")).executeTakeFirst(),
   15	      Promise.resolve(null),
   16	      db.selectFrom("serviceInvoices as i").leftJoin("customers as c", "c.id", "i.customerId").select(["i.id", "i.invoiceNumber", "i.description", "i.totalAmount", "i.status", "i.createdAt", "c.name as customerName"]).orderBy("i.createdAt", "desc").limit(300).execute(),
   17	      db.selectFrom("serviceReceipts as r").leftJoin("customers as c", "c.id", "r.customerId").select(["r.id", "r.receiptNumber", "r.amountPaid", "r.paymentMethod", "r.createdAt", "c.name as customerName"]).orderBy("r.createdAt", "desc").limit(300).execute(),
   18	      db.selectFrom("businessCosts").selectAll().orderBy("incurredOn", "desc").limit(300).execute(),
   19	    ]);
   20	    const invoiced = Number(invoiceTotals?.total ?? 0);
   21	    const paid = Number(receipts?.total ?? 0);
   22	    const cost = Number(costs?.total ?? 0);
   23	    return new Response(superjson.stringify({ summary: { customers: Number(customers?.count ?? 0), staff: Number(staff?.count ?? 0), sales: invoiced, collections: paid, costs: cost, debts: Math.max(0, invoiced - paid) }, invoices, receipts: receiptRows, costs: costRows }), { headers: { "Content-Type": "application/json" } });
   24	  } catch (error) {
   25	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to generate reports." }), { status: 401, headers: { "Content-Type": "application/json" } });
   26	  }
   27	}

