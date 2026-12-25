import { db } from "./db";
import { calculateInvoiceTotals } from "./invoiceMath";
import { isSafeExternalUrl } from "./isSafeExternalUrl";

const fields: Record<string, { allowed: string[]; dates?: string[]; numbers?: string[]; booleans?: string[] }> = {
  customers: { allowed: ["name", "email", "phone", "company", "address", "contactPerson", "customerType", "status"] },
  serviceRequests: { allowed: ["title", "description", "serviceLocation", "priority", "categoryId", "assignedTo"], numbers: ["categoryId", "assignedTo"] },
  contracts: { allowed: ["title", "description", "startDate", "endDate", "value", "status"], dates: ["startDate", "endDate"], numbers: ["value"] },
  projects: { allowed: ["name", "description", "startDate", "targetDate", "status", "progressPercent", "contractId"], dates: ["startDate", "targetDate"], numbers: ["progressPercent", "contractId"] },
  assets: { allowed: ["name", "category", "serialNumber", "installationDate", "warrantyEnd", "notes", "customerId"], dates: ["installationDate", "warrantyEnd"], numbers: ["customerId"] },
  dataSubscriptions: { allowed: ["provider", "bundleName", "dataAllowance", "renewalDate", "active", "reminderDays"], dates: ["renewalDate"], booleans: ["active"] },
  serviceCategories: { allowed: ["name", "description", "active", "defaultPrice"], booleans: ["active"], numbers: ["defaultPrice"] },
  serviceInvoices: { allowed: ["dueDate", "notes"], dates: ["dueDate"] },
  businessCosts: { allowed: ["category", "description", "amount", "incurredOn", "vendor", "notes"], dates: ["incurredOn"], numbers: ["amount"] },
  homepageGallery: { allowed: ["caption", "altText", "sortOrder", "active", "targetUrl", "imageUrl", "mediaType"], numbers: ["sortOrder"], booleans: ["active"] },
  users: { allowed: ["displayName", "email", "phone", "address"] },
  tasks: { allowed: ["title", "description", "assignedTo", "status", "dueAt"], dates: ["dueAt"], numbers: ["assignedTo"] },
  slaPolicies: { allowed: ["name", "priority", "responseMinutes", "resolutionMinutes", "active", "categoryId"], numbers: ["responseMinutes", "resolutionMinutes", "categoryId"], booleans: ["active"] },
  taskComments: { allowed: ["comment", "internalOnly"], booleans: ["internalOnly"] },
  projectMilestones: { allowed: ["title", "dueDate", "completedAt", "status"], dates: ["dueDate", "completedAt"] },
  serviceInvoiceItems: { allowed: ["description", "quantity", "unitPrice"], numbers: ["quantity", "unitPrice"] },
  serviceReceipts: { allowed: ["amountPaid", "paymentMethod", "paymentReference"], numbers: ["amountPaid"] },
  appSettings: { allowed: ["headline", "intro", "heroImage", "phone", "email", "address", "announcement", "news", "enabled", "vatRate", "sender"], numbers: ["vatRate"], booleans: ["enabled"] },
};

export async function applyBusinessRecordChange(entityType: string, entityId: string, proposed: Record<string, unknown>, apply = true) {
  const config = fields[entityType];
  if (!config) throw new Error("This record type cannot be edited through the data correction workflow.");
  const keys = Object.keys(proposed);
  if (!keys.length || keys.some(key => !config.allowed.includes(key))) throw new Error("The change includes an unsupported or system-generated field.");
  const table = entityType as any;
  const settingsKey = entityType === "appSettings" && entityId === "1" ? "invoice_tax_config" : entityType === "appSettings" && entityId === "2" ? "email_from" : "homepage_content";
  const current = entityType === "appSettings"
    ? (await db.selectFrom("appSettings").selectAll().where("key", "=", settingsKey).executeTakeFirst()) || { value: {} }
    : await (db as any).selectFrom(table).selectAll().where("id", "=", entityId).executeTakeFirst();
  if (!current) throw new Error("The selected record could not be found.");
  if (entityType === "users" && String(entityId) === "1") throw new Error("The primary Super Admin account is protected and cannot be edited through record management.");
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(proposed)) {
    if (config.dates?.includes(key)) normalized[key] = value ? new Date(String(value)) : null;
    else if (config.numbers?.includes(key)) normalized[key] = value === "" || value === null ? null : Number(value);
    else if (config.booleans?.includes(key)) normalized[key] = value === true || value === "true";
    else normalized[key] = value === null ? null : String(value);
  }
  if (entityType === "homepageGallery" && normalized.targetUrl !== undefined) {
    const targetUrl = String(normalized.targetUrl ?? "").trim();
    if (targetUrl && !isSafeExternalUrl(targetUrl)) throw new Error("Target links must use HTTP or HTTPS.");
    normalized.targetUrl = targetUrl || null;
  }
  if (entityType === "projects" && normalized.progressPercent !== undefined && (Number(normalized.progressPercent) < 0 || Number(normalized.progressPercent) > 100)) throw new Error("Project progress must be between 0 and 100.");
  if (entityType === "serviceRequests" && normalized.priority !== undefined && !["low", "normal", "high", "critical"].includes(String(normalized.priority))) throw new Error("Invalid service priority.");
  if (apply) {
    if (entityType === "appSettings") {
      const value = settingsKey === "email_from" ? String(normalized.sender ?? "") : { ...((current.value && typeof current.value === "object") ? current.value as Record<string, unknown> : {}), ...normalized };
      await db.insertInto("appSettings").values({ key: settingsKey, value: value as any, updatedAt: new Date() }).onConflict(oc => oc.column("key").doUpdateSet({ value: value as any, updatedAt: new Date() })).execute();
    } else {
      if (entityType === "serviceInvoiceItems") {
        const payment = await db.selectFrom("serviceReceipts").select("id").where("invoiceId", "=", current.invoiceId).executeTakeFirst();
        if (payment) throw new Error("Invoice line items cannot be edited after a payment has been recorded. Void and reissue the invoice instead.");
        normalized.lineTotal = Number(normalized.quantity ?? current.quantity) * Number(normalized.unitPrice ?? current.unitPrice);
      }
      await (db as any).updateTable(table).set(normalized).where("id", "=", entityId).execute();
      if (entityType === "serviceInvoiceItems") {
        const invoiceId = current.invoiceId;
        const totals = await db.selectFrom("serviceInvoiceItems").select(db.fn.sum("lineTotal").as("subtotal")).where("invoiceId", "=", invoiceId).executeTakeFirst();
        const invoice = await db.selectFrom("serviceInvoices").select(["discountAmount", "vatRate"]).where("id", "=", invoiceId).executeTakeFirst();
        const subtotal = Number(totals?.subtotal || 0);
        const recalculated = calculateInvoiceTotals([{ quantity: 1, unitPrice: subtotal }], Number(invoice?.discountAmount || 0), { enabled: true, vatRate: Number(invoice?.vatRate || 0) });
        await db.updateTable("serviceInvoices").set(recalculated).where("id", "=", invoiceId).execute();
      }
      if (entityType === "serviceReceipts" && current.invoiceId) {
        const paid = await db.selectFrom("serviceReceipts").select(db.fn.sum("amountPaid").as("paid")).where("invoiceId", "=", current.invoiceId).executeTakeFirst();
        const invoice = await db.selectFrom("serviceInvoices").select("totalAmount").where("id", "=", current.invoiceId).executeTakeFirst();
        const amount = Number(paid?.paid || 0); const total = Number(invoice?.totalAmount || 0);
        await db.updateTable("serviceInvoices").set({ status: amount >= total ? "paid" : amount > 0 ? "partially_paid" : "issued" }).where("id", "=", current.invoiceId).execute();
      }
    }
  }
  const beforeData: Record<string, unknown> = {};
  for (const key of keys) { const value = entityType === "appSettings" ? (current.value as Record<string, unknown>)?.[key] : current[key]; beforeData[key] = value instanceof Date ? value.toISOString() : value; }
  const proposedData: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(normalized)) proposedData[key] = value instanceof Date ? value.toISOString() : value;
  return { beforeData, proposedData };
}