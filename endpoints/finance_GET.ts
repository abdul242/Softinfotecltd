import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const isAdmin = user.role === "admin" || user.role === "super_admin";
    if (!isAdmin && user.role !== "user") return new Response(superjson.stringify({ error: "Finance access is restricted to administrators and customers." }), { status: 403, headers: { "Content-Type": "application/json" } });
    const customer = isAdmin ? null : await db.selectFrom("customers").select("id").where("userId", "=", String(user.id)).executeTakeFirst();
    const invoicesQuery = db.selectFrom("serviceInvoices as i").leftJoin("customers as c", "c.id", "i.customerId").leftJoin("serviceRequests as r", "r.id", "i.serviceRequestId")
      .select(["i.id", "i.invoiceNumber", "i.serviceRequestId", "i.customerId", "i.description", "i.subtotal", "i.discountAmount", "i.vatRate", "i.taxAmount", "i.totalAmount", "i.status", "i.dueDate", "i.notes", "i.createdAt", "c.name as customerName", "r.reference", "r.title as requestTitle"]).orderBy("i.createdAt", "desc").limit(500);
    const receiptsQuery = db.selectFrom("serviceReceipts as p").leftJoin("customers as c", "c.id", "p.customerId").leftJoin("serviceInvoices as i", "i.id", "p.invoiceId").leftJoin("serviceRequests as r", "r.id", "p.serviceRequestId")
      .select(["p.id", "p.receiptNumber", "p.invoiceId", "p.serviceRequestId", "p.customerId", "p.amountPaid", "p.paymentMethod", "p.paymentReference", "p.createdAt", "c.name as customerName", "i.invoiceNumber", "r.reference", "r.title as requestTitle"]).orderBy("p.createdAt", "desc").limit(500);
    const requestsQuery = db.selectFrom("serviceRequests as r").leftJoin("customers as c", "c.id", "r.customerId").leftJoin("users as u", "u.id", "r.assignedTo")
      .select(["r.id", "r.reference", "r.title", "r.description", "r.status", "r.customerId", "c.name as customerName", "r.assignedTo", "u.displayName as supportName"]).orderBy("r.createdAt", "desc").limit(500);
    const [invoices, receipts, serviceRequests, customers, staff, invoiceItems, costs, taxSetting, emailSetting] = await Promise.all([
      isAdmin ? invoicesQuery.execute() : customer ? invoicesQuery.where("i.customerId", "=", customer.id).execute() : Promise.resolve([]),
      isAdmin ? receiptsQuery.execute() : customer ? receiptsQuery.where("p.customerId", "=", customer.id).execute() : Promise.resolve([]),
      isAdmin ? requestsQuery.execute() : customer ? requestsQuery.where("r.customerId", "=", customer.id).execute() : Promise.resolve([]),
      isAdmin ? db.selectFrom("customers").select(["id", "name", "customerCode"]).orderBy("name").execute() : Promise.resolve([]),
      isAdmin ? db.selectFrom("users").select(["id", "displayName", "accountCode"]).where("role", "=", "engineer").orderBy("displayName").execute() : Promise.resolve([]),
      isAdmin ? db.selectFrom("serviceInvoiceItems").selectAll().orderBy("id", "asc").limit(2000).execute() : customer ? db.selectFrom("serviceInvoiceItems as item").innerJoin("serviceInvoices as inv", "inv.id", "item.invoiceId").select(["item.id", "item.invoiceId", "item.description", "item.quantity", "item.unitPrice", "item.lineTotal", "item.createdAt"]).where("inv.customerId", "=", customer.id).orderBy("item.id", "asc").execute() : Promise.resolve([]),
      isAdmin ? db.selectFrom("businessCosts").selectAll().orderBy("incurredOn", "desc").limit(1000).execute() : Promise.resolve([]),
      db.selectFrom("appSettings").select("value").where("key", "=", "invoice_tax_config").executeTakeFirst(),
      db.selectFrom("appSettings").select("value").where("key", "=", "email_from").executeTakeFirst()
    ]);
    const paidRows = invoices.length
      ? await db.selectFrom("serviceReceipts").select(["invoiceId", db.fn.sum("amountPaid").as("paid")]).where("invoiceId", "in", invoices.map(invoice => invoice.id)).groupBy("invoiceId").execute()
      : [];
    const paidByInvoice = new Map(paidRows.map(row => [String(row.invoiceId), Number(row.paid ?? 0)]));
    const paymentTotals = invoices.map(invoice => {
      const amountPaid = paidByInvoice.get(String(invoice.id)) ?? 0;
      return { invoiceId: String(invoice.id), amountPaid, balance: Math.max(0, Number(invoice.totalAmount) - amountPaid) };
    });
    return new Response(superjson.stringify({ invoices, receipts, serviceRequests, customers, staff, paymentTotals, invoiceItems, costs, taxConfig: taxSetting?.value || { enabled: true, vatRate: 7.5 }, emailFrom: emailSetting?.value || "" }), { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("Finance records failed", error);
    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to load finance records." }), { status: 401, headers: { "Content-Type": "application/json" } });
  }
}
