import { db } from "./db";
import { calculateInvoiceTotals } from "./invoiceMath";

const allowed = new Set(["customers", "serviceRequests", "tasks", "contracts", "projects", "assets", "dataSubscriptions", "serviceCategories", "slaPolicies", "serviceInvoices", "serviceInvoiceItems", "serviceReceipts", "businessCosts", "homepageGallery", "taskComments", "projectMilestones", "users"]);

export async function applyBusinessRecordDeletion(entityType: string, entityId: string) {
  if (!allowed.has(entityType)) throw new Error("This system-generated record type cannot be deleted.");
  if (entityType === "users" && entityId === "1") throw new Error("The primary Super Admin account is protected from deletion.");
  const table = entityType as any;
  const current = await (db as any).selectFrom(table).selectAll().where("id", "=", entityId).executeTakeFirst();
  if (!current) throw new Error("The selected record no longer exists.");
  let action = "deleted";
  await db.transaction().execute(async trx => {
    const t = trx as any;
    if (entityType === "users") {
      const [customerLink, requestLink, taskLink] = await Promise.all([
        t.selectFrom("customers").select("id").where("userId", "=", entityId).executeTakeFirst(),
        t.selectFrom("serviceRequests").select("id").where((eb: any) => eb.or([eb("createdBy", "=", entityId), eb("assignedTo", "=", entityId)])).executeTakeFirst(),
        t.selectFrom("tasks").select("id").where((eb: any) => eb.or([eb("createdBy", "=", entityId), eb("assignedTo", "=", entityId)])).executeTakeFirst(),
      ]);
      if (customerLink || requestLink || taskLink) throw new Error("This account is linked to customer or operational records. Reassign or unlink those records before deleting the account.");
      await t.deleteFrom("sessions").where("userId", "=", entityId).execute();
      await t.deleteFrom("passwordResetCodes").where("userId", "=", entityId).execute();
      await t.deleteFrom("userPasswords").where("userId", "=", entityId).execute();
      await t.updateTable("auditLogs").set({ actorId: null }).where("actorId", "=", entityId).execute();
      await t.updateTable("taskComments").set({ authorId: null }).where("authorId", "=", entityId).execute();
      await t.updateTable("notificationLogs").set({ userId: null }).where("userId", "=", entityId).execute();
      await t.updateTable("serviceInvoices").set({ createdBy: null }).where("createdBy", "=", entityId).execute();
      await t.updateTable("serviceReceipts").set({ receivedBy: null }).where("receivedBy", "=", entityId).execute();
      await t.updateTable("businessCosts").set({ createdBy: null }).where("createdBy", "=", entityId).execute();
      await t.updateTable("homepageGallery").set({ uploadedBy: null }).where("uploadedBy", "=", entityId).execute();
      await t.deleteFrom("users").where("id", "=", entityId).execute();
    } else if (entityType === "customers") {
      await t.updateTable("customers").set({ status: "inactive" }).where("id", "=", entityId).execute(); action = "archived";
    } else if (entityType === "serviceRequests") {
      const linked = await t.selectFrom("tasks").select("id").where("requestId", "=", entityId).executeTakeFirst();
      const invoice = await t.selectFrom("serviceInvoices").select("id").where("serviceRequestId", "=", entityId).executeTakeFirst();
      const confirmation = await t.selectFrom("serviceCompletionConfirmations").select("id").where("requestId", "=", entityId).executeTakeFirst();
      if (linked || invoice || confirmation) { await t.updateTable("serviceRequests").set({ status: "cancelled" }).where("id", "=", entityId).execute(); await t.updateTable("tasks").set({ status: "cancelled" }).where("requestId", "=", entityId).execute(); action = "cancelled"; }
      else await t.deleteFrom("serviceRequests").where("id", "=", entityId).execute();
    } else if (entityType === "tasks") {
      const comments = await t.selectFrom("taskComments").select("id").where("taskId", "=", entityId).executeTakeFirst();
      if (comments) { await t.updateTable("tasks").set({ status: "cancelled" }).where("id", "=", entityId).execute(); action = "cancelled"; }
      else await t.deleteFrom("tasks").where("id", "=", entityId).execute();
    } else if (entityType === "contracts") {
      const linked = await t.selectFrom("projects").select("id").where("contractId", "=", entityId).executeTakeFirst();
      if (linked) { await t.updateTable("contracts").set({ status: "cancelled" }).where("id", "=", entityId).execute(); action = "cancelled"; }
      else await t.deleteFrom("contracts").where("id", "=", entityId).execute();
    } else if (entityType === "projects") {
      const linked = await t.selectFrom("projectMilestones").select("id").where("projectId", "=", entityId).executeTakeFirst();
      if (linked) { await t.updateTable("projects").set({ status: "cancelled" }).where("id", "=", entityId).execute(); action = "cancelled"; }
      else await t.deleteFrom("projects").where("id", "=", entityId).execute();
    } else if (entityType === "dataSubscriptions") {
      await t.updateTable("dataSubscriptions").set({ active: false }).where("id", "=", entityId).execute(); action = "deactivated";
    } else if (entityType === "serviceCategories" || entityType === "slaPolicies" || entityType === "homepageGallery") {
      await t.updateTable(table).set({ active: false }).where("id", "=", entityId).execute(); action = "deactivated";
    } else if (entityType === "serviceInvoices") {
      const paid = await t.selectFrom("serviceReceipts").select("id").where("invoiceId", "=", entityId).executeTakeFirst();
      if (paid) { await t.updateTable("serviceInvoices").set({ status: "void" }).where("id", "=", entityId).execute(); action = "voided"; }
      else { await t.deleteFrom("serviceInvoiceItems").where("invoiceId", "=", entityId).execute(); await t.deleteFrom("serviceInvoices").where("id", "=", entityId).execute(); }
    } else if (entityType === "serviceInvoiceItems") {
      const invoiceId = String(current.invoiceId);
      const invoice = await t.selectFrom("serviceInvoices").select(["discountAmount", "vatRate"]).where("id", "=", invoiceId).forUpdate().executeTakeFirst();
      if (!invoice) throw new Error("The linked invoice no longer exists.");
      const receipt = await t.selectFrom("serviceReceipts as r").innerJoin("serviceInvoices as i", "i.id", "r.invoiceId").innerJoin("serviceInvoiceItems as item", "item.invoiceId", "i.id").select("r.id").where("item.id", "=", entityId).executeTakeFirst();
      if (receipt) throw new Error("An invoice item with recorded payments cannot be deleted. Void and reissue the invoice instead.");
      await t.deleteFrom("serviceInvoiceItems").where("id", "=", entityId).execute();
      const items = await t.selectFrom("serviceInvoiceItems").select(db.fn.sum("lineTotal").as("subtotal")).where("invoiceId", "=", invoiceId).executeTakeFirst();
      const subtotal = Number(items?.subtotal || 0);
      const totals = calculateInvoiceTotals([{ quantity: 1, unitPrice: subtotal }], Number(invoice.discountAmount || 0), { enabled: true, vatRate: Number(invoice.vatRate || 0) });
      await t.updateTable("serviceInvoices").set(totals).where("id", "=", invoiceId).execute();
    } else if (entityType === "serviceReceipts") {
      if (current.invoiceId) {
        const invoice = await t.selectFrom("serviceInvoices").select(["totalAmount", "status"]).where("id", "=", current.invoiceId).forUpdate().executeTakeFirst();
        if (!invoice) throw new Error("The linked invoice no longer exists.");
        await t.deleteFrom("serviceReceipts").where("id", "=", entityId).execute();
        const paid = await t.selectFrom("serviceReceipts").select(db.fn.sum("amountPaid").as("paid")).where("invoiceId", "=", current.invoiceId).executeTakeFirst();
        const amount = Number(paid?.paid || 0);
        const total = Number(invoice?.totalAmount || 0);
        const status = invoice.status === "void" ? "void" : amount > 0 && amount >= total ? "paid" : amount > 0 ? "partially_paid" : "issued";
        await t.updateTable("serviceInvoices").set({ status }).where("id", "=", current.invoiceId).execute();
      } else await t.deleteFrom("serviceReceipts").where("id", "=", entityId).execute();
    } else if (entityType === "businessCosts" || entityType === "assets" || entityType === "taskComments" || entityType === "projectMilestones") {
      await t.deleteFrom(table).where("id", "=", entityId).execute();
    }
  });
  return { action, beforeData: Object.fromEntries(Object.entries(current).filter(([key]) => !/password|token|secret|hash/i.test(key))) };
}

