import { db } from "./db";
import { calculateInvoiceTotals } from "./invoiceMath";

const fields: Record<string, { allowed: string[]; dates?: string[]; numbers?: string[]; booleans?: string[] }> = {
  customers: { allowed: ["name", "email", "phone", "company", "address", "contactPerson", "customerType", "status"] },
  serviceRequests: { allowed: ["title", "description", "serviceLocation", "priority", "categoryId", "assignedTo"], numbers: ["categoryId", "assignedTo"] },
  contracts: { allowed: ["title", "description", "startDate", "endDate", "value", "status"], dates: ["startDate", "endDate"], numbers: ["value"] },
  projects: { allowed: ["name", "description", "startDate", "targetDate", "status", "progressPercent", "contractId"], dates: ["startDate", "targetDate"], numbers: ["progressPercent", "contractId"] },
  assets: { allowed: ["name", "category", "serialNumber", "installationDate", "warrantyEnd", "notes", "customerId"], dates: ["installationDate", "warrantyEnd"], numbers: ["customerId"] },
   10	  dataSubscriptions: { allowed: ["provider", "bundleName", "dataAllowance", "renewalDate", "active", "reminderDays"], dates: ["renewalDate"], booleans: ["active"] },
   11	  serviceCategories: { allowed: ["name", "description", "active", "defaultPrice"], booleans: ["active"], numbers: ["defaultPrice"] },
   12	  serviceInvoices: { allowed: ["dueDate", "notes"], dates: ["dueDate"] },
   13	  businessCosts: { allowed: ["category", "description", "amount", "incurredOn", "vendor", "notes"], dates: ["incurredOn"], numbers: ["amount"] },
   14	  homepageGallery: { allowed: ["caption", "altText", "sortOrder", "active", "targetUrl", "imageUrl", "mediaType"], numbers: ["sortOrder"], booleans: ["active"] },
   15	  users: { allowed: ["displayName", "email", "phone", "address"] },
   16	  tasks: { allowed: ["title", "description", "assignedTo", "status", "dueAt"], dates: ["dueAt"], numbers: ["assignedTo"] },
   17	  slaPolicies: { allowed: ["name", "priority", "responseMinutes", "resolutionMinutes", "active", "categoryId"], numbers: ["responseMinutes", "resolutionMinutes", "categoryId"], booleans: ["active"] },
   18	  taskComments: { allowed: ["comment", "internalOnly"], booleans: ["internalOnly"] },
   19	  projectMilestones: { allowed: ["title", "dueDate", "completedAt", "status"], dates: ["dueDate", "completedAt"] },
   20	  serviceInvoiceItems: { allowed: ["description", "quantity", "unitPrice"], numbers: ["quantity", "unitPrice"] },
   21	  serviceReceipts: { allowed: ["amountPaid", "paymentMethod", "paymentReference"], numbers: ["amountPaid"] },
   22	  appSettings: { allowed: ["headline", "intro", "heroImage", "phone", "email", "address", "announcement", "news", "enabled", "vatRate", "sender"], numbers: ["vatRate"], booleans: ["enabled"] },
   23	};
   24	
   25	export async function applyBusinessRecordChange(entityType: string, entityId: string, proposed: Record<string, unknown>, apply = true) {
   26	  const config = fields[entityType];
   27	  if (!config) throw new Error("This record type cannot be edited through the data correction workflow.");
   28	  const keys = Object.keys(proposed);
   29	  if (!keys.length || keys.some(key => !config.allowed.includes(key))) throw new Error("The change includes an unsupported or system-generated field.");
   30	  const table = entityType as any;
   31	  const settingsKey = entityType === "appSettings" && entityId === "1" ? "invoice_tax_config" : entityType === "appSettings" && entityId === "2" ? "email_from" : "homepage_content";
   32	  const current = entityType === "appSettings"
   33	    ? (await db.selectFrom("appSettings").selectAll().where("key", "=", settingsKey).executeTakeFirst()) || { value: {} }
   34	    : await (db as any).selectFrom(table).selectAll().where("id", "=", entityId).executeTakeFirst();
   35	  if (!current) throw new Error("The selected record could not be found.");
   36	  if (entityType === "users" && String(entityId) === "1") throw new Error("The primary Super Admin account is protected and cannot be edited through record management.");
   37	  const normalized: Record<string, unknown> = {};
   38	  for (const [key, value] of Object.entries(proposed)) {
   39	    if (config.dates?.includes(key)) normalized[key] = value ? new Date(String(value)) : null;
   40	    else if (config.numbers?.includes(key)) normalized[key] = value === "" || value === null ? null : Number(value);
   41	    else if (config.booleans?.includes(key)) normalized[key] = value === true || value === "true";
   42	    else normalized[key] = value === null ? null : String(value);
   43	  }
   44	  if (entityType === "projects" && normalized.progressPercent !== undefined && (Number(normalized.progressPercent) < 0 || Number(normalized.progressPercent) > 100)) throw new Error("Project progress must be between 0 and 100.");
   45	  if (entityType === "serviceRequests" && normalized.priority !== undefined && !["low", "normal", "high", "critical"].includes(String(normalized.priority))) throw new Error("Invalid service priority.");
   46	  if (apply) {
   47	    if (entityType === "appSettings") {
   48	      const value = settingsKey === "email_from" ? String(normalized.sender ?? "") : { ...((current.value && typeof current.value === "object") ? current.value as Record<string, unknown> : {}), ...normalized };
   49	      await db.insertInto("appSettings").values({ key: settingsKey, value: value as any, updatedAt: new Date() }).onConflict(oc => oc.column("key").doUpdateSet({ value: value as any, updatedAt: new Date() })).execute();
   50	    } else {
   51	      if (entityType === "serviceInvoiceItems") {
   52	        const payment = await db.selectFrom("serviceReceipts").select("id").where("invoiceId", "=", current.invoiceId).executeTakeFirst();
   53	        if (payment) throw new Error("Invoice line items cannot be edited after a payment has been recorded. Void and reissue the invoice instead.");
   54	        normalized.lineTotal = Number(normalized.quantity ?? current.quantity) * Number(normalized.unitPrice ?? current.unitPrice);
   55	      }
   56	      await (db as any).updateTable(table).set(normalized).where("id", "=", entityId).execute();
   57	      if (entityType === "serviceInvoiceItems") {
   58	        const invoiceId = current.invoiceId;
   59	        const totals = await db.selectFrom("serviceInvoiceItems").select(db.fn.sum("lineTotal").as("subtotal")).where("invoiceId", "=", invoiceId).executeTakeFirst();
   60	        const invoice = await db.selectFrom("serviceInvoices").select(["discountAmount", "vatRate"]).where("id", "=", invoiceId).executeTakeFirst();
   61	        const subtotal = Number(totals?.subtotal || 0);
   62	        const recalculated = calculateInvoiceTotals([{ quantity: 1, unitPrice: subtotal }], Number(invoice?.discountAmount || 0), { enabled: true, vatRate: Number(invoice?.vatRate || 0) });
   63	        await db.updateTable("serviceInvoices").set(recalculated).where("id", "=", invoiceId).execute();
   64	      }
   65	      if (entityType === "serviceReceipts" && current.invoiceId) {
   66	        const paid = await db.selectFrom("serviceReceipts").select(db.fn.sum("amountPaid").as("paid")).where("invoiceId", "=", current.invoiceId).executeTakeFirst();
   67	        const invoice = await db.selectFrom("serviceInvoices").select("totalAmount").where("id", "=", current.invoiceId).executeTakeFirst();
   68	        const amount = Number(paid?.paid || 0); const total = Number(invoice?.totalAmount || 0);
   69	        await db.updateTable("serviceInvoices").set({ status: amount >= total ? "paid" : amount > 0 ? "partially_paid" : "issued" }).where("id", "=", current.invoiceId).execute();
   70	      }
   71	    }
   72	  }
   73	  const beforeData: Record<string, unknown> = {};
   74	  for (const key of keys) { const value = entityType === "appSettings" ? (current.value as Record<string, unknown>)?.[key] : current[key]; beforeData[key] = value instanceof Date ? value.toISOString() : value; }
   75	  const proposedData: Record<string, unknown> = {};
   76	  for (const [key, value] of Object.entries(normalized)) proposedData[key] = value instanceof Date ? value.toISOString() : value;
   77	  return { beforeData, proposedData };
   78	}