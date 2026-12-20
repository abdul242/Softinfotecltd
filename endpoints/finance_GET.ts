import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const isAdmin = user.role === "admin" || user.role === "super_admin";
    if (!isAdmin && user.role !== "user") return new Response(superjson.stringify({ error: "Finance access is restricted to administrators and customers." }), { status: 403, headers: { "Content-Type": "application/json" } });
   10	    const customer = isAdmin ? null : await db.selectFrom("customers").select("id").where("userId", "=", String(user.id)).executeTakeFirst();
   11	    const invoicesQuery = db.selectFrom("serviceInvoices as i").leftJoin("customers as c", "c.id", "i.customerId").leftJoin("serviceRequests as r", "r.id", "i.serviceRequestId")
   12	      .select(["i.id", "i.invoiceNumber", "i.serviceRequestId", "i.customerId", "i.description", "i.subtotal", "i.discountAmount", "i.vatRate", "i.taxAmount", "i.totalAmount", "i.status", "i.dueDate", "i.notes", "i.createdAt", "c.name as customerName", "r.reference", "r.title as requestTitle"]).orderBy("i.createdAt", "desc").limit(500);
   13	    const receiptsQuery = db.selectFrom("serviceReceipts as p").leftJoin("customers as c", "c.id", "p.customerId").leftJoin("serviceInvoices as i", "i.id", "p.invoiceId").leftJoin("serviceRequests as r", "r.id", "p.serviceRequestId")
   14	      .select(["p.id", "p.receiptNumber", "p.invoiceId", "p.serviceRequestId", "p.customerId", "p.amountPaid", "p.paymentMethod", "p.paymentReference", "p.createdAt", "c.name as customerName", "i.invoiceNumber", "r.reference", "r.title as requestTitle"]).orderBy("p.createdAt", "desc").limit(500);
   15	    const requestsQuery = db.selectFrom("serviceRequests as r").leftJoin("customers as c", "c.id", "r.customerId").leftJoin("users as u", "u.id", "r.assignedTo")
   16	      .select(["r.id", "r.reference", "r.title", "r.description", "r.status", "r.customerId", "c.name as customerName", "r.assignedTo", "u.displayName as supportName"]).orderBy("r.createdAt", "desc").limit(500);
   17	    const [invoices, receipts, serviceRequests, customers, staff, invoiceItems, costs, taxSetting, emailSetting] = await Promise.all([
   18	      isAdmin ? invoicesQuery.execute() : customer ? invoicesQuery.where("i.customerId", "=", customer.id).execute() : Promise.resolve([]),
   19	      isAdmin ? receiptsQuery.execute() : customer ? receiptsQuery.where("p.customerId", "=", customer.id).execute() : Promise.resolve([]),
   20	      isAdmin ? requestsQuery.execute() : customer ? requestsQuery.where("r.customerId", "=", customer.id).execute() : Promise.resolve([]),
   21	      isAdmin ? db.selectFrom("customers").select(["id", "name", "customerCode"]).orderBy("name").execute() : Promise.resolve([]),
   22	      isAdmin ? db.selectFrom("users").select(["id", "displayName", "accountCode"]).where("role", "=", "engineer").orderBy("displayName").execute() : Promise.resolve([]),
   23	      isAdmin ? db.selectFrom("serviceInvoiceItems").selectAll().orderBy("id", "asc").limit(2000).execute() : customer ? db.selectFrom("serviceInvoiceItems as item").innerJoin("serviceInvoices as inv", "inv.id", "item.invoiceId").select(["item.id", "item.invoiceId", "item.description", "item.quantity", "item.unitPrice", "item.lineTotal", "item.createdAt"]).where("inv.customerId", "=", customer.id).orderBy("item.id", "asc").execute() : Promise.resolve([]),
   24	      isAdmin ? db.selectFrom("businessCosts").selectAll().orderBy("incurredOn", "desc").limit(1000).execute() : Promise.resolve([]),
   25	      db.selectFrom("appSettings").select("value").where("key", "=", "invoice_tax_config").executeTakeFirst(),
   26	      db.selectFrom("appSettings").select("value").where("key", "=", "email_from").executeTakeFirst()
   27	    ]);
   28	    const paymentTotals = await Promise.all(invoices.map(async invoice => {
   29	      const total = await db.selectFrom("serviceReceipts").select(db.fn.sum("amountPaid").as("paid")).where("invoiceId", "=", invoice.id).executeTakeFirst();
   30	      return { invoiceId: String(invoice.id), amountPaid: Number(total?.paid ?? 0), balance: Math.max(0, Number(invoice.totalAmount) - Number(total?.paid ?? 0)) };
   31	    }));
   32	    return new Response(superjson.stringify({ invoices, receipts, serviceRequests, customers, staff, paymentTotals, invoiceItems, costs, taxConfig: taxSetting?.value || { enabled: true, vatRate: 7.5 }, emailFrom: emailSetting?.value || "" }), { headers: { "Content-Type": "application/json" } });
   33	  } catch (error) {
   34	    console.error("Finance records failed", error);
   35	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to load finance records." }), { status: 401, headers: { "Content-Type": "application/json" } });
   36	  }
   37	}
   38	

