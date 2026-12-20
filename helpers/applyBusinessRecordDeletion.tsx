import { db } from "./db";

const allowed = new Set(["customers", "serviceRequests", "tasks", "contracts", "projects", "assets", "dataSubscriptions", "serviceCategories", "slaPolicies", "serviceInvoices", "serviceInvoiceItems", "serviceReceipts", "businessCosts", "homepageGallery", "taskComments", "projectMilestones", "users"]);

export async function applyBusinessRecordDeletion(entityType: string, entityId: string) {
  if (!allowed.has(entityType)) throw new Error("This system-generated record type cannot be deleted.");
  if (entityType === "users" && entityId === "1") throw new Error("The primary Super Admin account is protected from deletion.");
  const table = entityType as any;
  const current = await (db as any).selectFrom(table).selectAll().where("id", "=", entityId).executeTakeFirst();
   10	  if (!current) throw new Error("The selected record no longer exists.");
   11	  let action = "deleted";
   12	  await db.transaction().execute(async trx => {
   13	    const t = trx as any;
   14	    if (entityType === "users") {
   15	      const [customerLink, requestLink, taskLink] = await Promise.all([
   16	        t.selectFrom("customers").select("id").where("userId", "=", entityId).executeTakeFirst(),
   17	        t.selectFrom("serviceRequests").select("id").where((eb: any) => eb.or([eb("createdBy", "=", entityId), eb("assignedTo", "=", entityId)])).executeTakeFirst(),
   18	        t.selectFrom("tasks").select("id").where((eb: any) => eb.or([eb("createdBy", "=", entityId), eb("assignedTo", "=", entityId)])).executeTakeFirst(),
   19	      ]);
   20	      if (customerLink || requestLink || taskLink) throw new Error("This account is linked to customer or operational records. Reassign or unlink those records before deleting the account.");
   21	      await t.deleteFrom("sessions").where("userId", "=", entityId).execute();
   22	      await t.deleteFrom("passwordResetCodes").where("userId", "=", entityId).execute();
   23	      await t.deleteFrom("userPasswords").where("userId", "=", entityId).execute();
   24	      await t.updateTable("auditLogs").set({ actorId: null }).where("actorId", "=", entityId).execute();
   25	      await t.updateTable("taskComments").set({ authorId: null }).where("authorId", "=", entityId).execute();
   26	      await t.updateTable("notificationLogs").set({ userId: null }).where("userId", "=", entityId).execute();
   27	      await t.updateTable("serviceInvoices").set({ createdBy: null }).where("createdBy", "=", entityId).execute();
   28	      await t.updateTable("serviceReceipts").set({ receivedBy: null }).where("receivedBy", "=", entityId).execute();
   29	      await t.updateTable("businessCosts").set({ createdBy: null }).where("createdBy", "=", entityId).execute();
   30	      await t.updateTable("homepageGallery").set({ uploadedBy: null }).where("uploadedBy", "=", entityId).execute();
   31	      await t.deleteFrom("users").where("id", "=", entityId).execute();
   32	    } else if (entityType === "customers") {
   33	      await t.updateTable("customers").set({ status: "inactive" }).where("id", "=", entityId).execute(); action = "archived";
   34	    } else if (entityType === "serviceRequests") {
   35	      const linked = await t.selectFrom("tasks").select("id").where("requestId", "=", entityId).executeTakeFirst();
   36	      const invoice = await t.selectFrom("serviceInvoices").select("id").where("serviceRequestId", "=", entityId).executeTakeFirst();
   37	      const confirmation = await t.selectFrom("serviceCompletionConfirmations").select("id").where("requestId", "=", entityId).executeTakeFirst();
   38	      if (linked || invoice || confirmation) { await t.updateTable("serviceRequests").set({ status: "cancelled" }).where("id", "=", entityId).execute(); await t.updateTable("tasks").set({ status: "cancelled" }).where("requestId", "=", entityId).execute(); action = "cancelled"; }
   39	      else await t.deleteFrom("serviceRequests").where("id", "=", entityId).execute();
   40	    } else if (entityType === "tasks") {
   41	      const comments = await t.selectFrom("taskComments").select("id").where("taskId", "=", entityId).executeTakeFirst();
   42	      if (comments) { await t.updateTable("tasks").set({ status: "cancelled" }).where("id", "=", entityId).execute(); action = "cancelled"; }
   43	      else await t.deleteFrom("tasks").where("id", "=", entityId).execute();
   44	    } else if (entityType === "contracts") {
   45	      const linked = await t.selectFrom("projects").select("id").where("contractId", "=", entityId).executeTakeFirst();
   46	      if (linked) { await t.updateTable("contracts").set({ status: "cancelled" }).where("id", "=", entityId).execute(); action = "cancelled"; }
   47	      else await t.deleteFrom("contracts").where("id", "=", entityId).execute();
   48	    } else if (entityType === "projects") {
   49	      const linked = await t.selectFrom("projectMilestones").select("id").where("projectId", "=", entityId).executeTakeFirst();
   50	      if (linked) { await t.updateTable("projects").set({ status: "cancelled" }).where("id", "=", entityId).execute(); action = "cancelled"; }
   51	      else await t.deleteFrom("projects").where("id", "=", entityId).execute();
   52	    } else if (entityType === "dataSubscriptions") {
   53	      await t.updateTable("dataSubscriptions").set({ active: false }).where("id", "=", entityId).execute(); action = "deactivated";
   54	    } else if (entityType === "serviceCategories" || entityType === "slaPolicies" || entityType === "homepageGallery") {
   55	      await t.updateTable(table).set({ active: false }).where("id", "=", entityId).execute(); action = "deactivated";
   56	    } else if (entityType === "serviceInvoices") {
   57	      const paid = await t.selectFrom("serviceReceipts").select("id").where("invoiceId", "=", entityId).executeTakeFirst();
   58	      if (paid) { await t.updateTable("serviceInvoices").set({ status: "void" }).where("id", "=", entityId).execute(); action = "voided"; }
   59	      else { await t.deleteFrom("serviceInvoiceItems").where("invoiceId", "=", entityId).execute(); await t.deleteFrom("serviceInvoices").where("id", "=", entityId).execute(); }
   60	    } else if (entityType === "serviceInvoiceItems") {
   61	      const receipt = await t.selectFrom("serviceReceipts as r").innerJoin("serviceInvoices as i", "i.id", "r.invoiceId").innerJoin("serviceInvoiceItems as item", "item.invoiceId", "i.id").select("r.id").where("item.id", "=", entityId).executeTakeFirst();
   62	      if (receipt) throw new Error("An invoice item with recorded payments cannot be deleted. Void and reissue the invoice instead.");
   63	      const invoiceId = String(current.invoiceId);
   64	      await t.deleteFrom("serviceInvoiceItems").where("id", "=", entityId).execute();
   65	      const items = await t.selectFrom("serviceInvoiceItems").select(db.fn.sum("lineTotal").as("subtotal")).where("invoiceId", "=", invoiceId).executeTakeFirst();
   66	      const invoice = await t.selectFrom("serviceInvoices").select("taxAmount").where("id", "=", invoiceId).executeTakeFirst();
   67	      const subtotal = Number(items?.subtotal || 0); await t.updateTable("serviceInvoices").set({ subtotal, totalAmount: subtotal + Number(invoice?.taxAmount || 0) }).where("id", "=", invoiceId).execute();
   68	    } else if (entityType === "serviceReceipts") {
   69	      await t.deleteFrom("serviceReceipts").where("id", "=", entityId).execute();
   70	    } else if (entityType === "businessCosts" || entityType === "assets" || entityType === "taskComments" || entityType === "projectMilestones") {
   71	      await t.deleteFrom(table).where("id", "=", entityId).execute();
   72	    }
   73	  });
   74	  return { action, beforeData: Object.fromEntries(Object.entries(current).filter(([key]) => !/password|token|secret|hash/i.test(key))) };
   75	}

