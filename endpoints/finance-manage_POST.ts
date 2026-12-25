import superjson from "superjson";
import { randomBytes } from "crypto";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";
import { calculateInvoiceTotals } from "../helpers/invoiceMath";
import { getHttpErrorStatus } from "../helpers/httpErrors";
import { isSafeExternalUrl } from "../helpers/isSafeExternalUrl";

const base = z.object({ action: z.enum(["invoice.create", "receipt.create", "cost.create", "gallery.add", "gallery.remove", "settings.emailFrom", "settings.homepage", "settings.vat"]), payload: z.record(z.string(), z.unknown()) });
const code = (prefix: string) => `SIT-${prefix}-${new Date().getFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
    const { action, payload } = base.parse(superjson.parse(await request.text()));
    let result: Record<string, unknown> = { ok: true };
    if (action === "invoice.create") {
      const x = z.object({ serviceRequestId: z.string().regex(/^\d+$/), items: z.array(z.object({ description: z.string().trim().min(2).max(300), quantity: z.coerce.number().positive().max(100000), unitPrice: z.coerce.number().min(0).max(1000000000) })).min(1).max(100), discountAmount: z.coerce.number().min(0).default(0), dueDate: z.string().optional(), notes: z.string().max(1000).optional() }).parse(payload);
      const requestRow = await db.selectFrom("serviceRequests").select(["id", "customerId"]).where("id", "=", x.serviceRequestId).executeTakeFirst();
      if (!requestRow || !requestRow.customerId) throw new Error("Selected work item is not linked to a customer.");
      const exists = await db.selectFrom("serviceInvoices").select("id").where("serviceRequestId", "=", x.serviceRequestId).executeTakeFirst();
      if (exists) throw new Error("An invoice already exists for this service request. Record additional payments against the existing invoice.");
      const taxSetting = await db.selectFrom("appSettings").select("value").where("key", "=", "invoice_tax_config").executeTakeFirst();
      const taxConfig = taxSetting?.value && typeof taxSetting.value === "object" ? taxSetting.value as any : { enabled: true, vatRate: 7.5 };
      const vatRate = taxConfig.enabled === false ? 0 : Math.max(0, Math.min(100, Number(taxConfig.vatRate ?? 7.5)));
      const invoiceNumber = code("INV");
      const totals = calculateInvoiceTotals(x.items, x.discountAmount, { enabled: taxConfig.enabled !== false, vatRate });
      const invoice = await db.transaction().execute(async trx => {
        const created = await trx.insertInto("serviceInvoices").values({ invoiceNumber, serviceRequestId: x.serviceRequestId, customerId: requestRow.customerId!, description: x.items.map(item => item.description).join("; ").slice(0, 500), ...totals, dueDate: x.dueDate ? new Date(x.dueDate) : null, notes: x.notes || null, createdBy: user.id, status: "issued" }).returning(["id", "invoiceNumber", "totalAmount"]).executeTakeFirstOrThrow();
        await trx.insertInto("serviceInvoiceItems").values(x.items.map(item => ({ invoiceId: created.id, description: item.description, quantity: item.quantity, unitPrice: item.unitPrice, lineTotal: item.quantity * item.unitPrice }))).execute();
        return created;
      });
      result = { ok: true, id: String(invoice.id), documentNumber: invoice.invoiceNumber, totalAmount: invoice.totalAmount };
    } else if (action === "receipt.create") {
      const x = z.object({ serviceRequestId: z.string().regex(/^\d+$/), invoiceId: z.string().regex(/^\d+$/).optional(), amountPaid: z.coerce.number().positive(), paymentMethod: z.enum(["cash", "bank_transfer", "pos", "card", "other"]), paymentReference: z.string().max(160).optional() }).parse(payload);
      const requestRow = await db.selectFrom("serviceRequests").select(["id", "customerId"]).where("id", "=", x.serviceRequestId).executeTakeFirst();
      if (!requestRow || !requestRow.customerId) throw new Error("Selected work item is not linked to a customer.");
      let invoice: any = null;
      if (x.invoiceId) {
        const found = await db.selectFrom("serviceInvoices").selectAll().where("id", "=", x.invoiceId).executeTakeFirst();
        if (!found) throw new Error("Invoice not found.");
        if (String(found.serviceRequestId) !== x.serviceRequestId || String(found.customerId) !== String(requestRow.customerId)) throw new Error("The selected invoice does not belong to this customer and work item.");
        invoice = found as any;
      }
      const receiptNumber = code("RCT");
      const receipt = await db.transaction().execute(async trx => {
        let invoiceTotalAmount: number | null = null;
        if (invoice) {
          const lockedInvoice = await trx.selectFrom("serviceInvoices").select(["id", "totalAmount", "status"]).where("id", "=", invoice.id).forUpdate().executeTakeFirst();
          if (!lockedInvoice) throw new Error("Invoice no longer exists.");
          if (lockedInvoice.status === "void") throw new Error("Payments cannot be added to a void invoice.");
          invoiceTotalAmount = Number(lockedInvoice.totalAmount);
          const paid = await trx.selectFrom("serviceReceipts").select(db.fn.sum("amountPaid").as("paid")).where("invoiceId", "=", lockedInvoice.id).executeTakeFirst();
          const outstanding = invoiceTotalAmount - Number(paid?.paid ?? 0);
          if (x.amountPaid > outstanding + 0.001) throw new Error("Payment exceeds the outstanding invoice balance.");
        }
        const created = await trx.insertInto("serviceReceipts").values({ receiptNumber, invoiceId: invoice?.id ?? null, serviceRequestId: requestRow.id, customerId: requestRow.customerId!, amountPaid: x.amountPaid, paymentMethod: x.paymentMethod, paymentReference: x.paymentReference || null, receivedBy: user.id }).returning(["id", "receiptNumber", "amountPaid", "createdAt"]).executeTakeFirstOrThrow();
        if (invoice) {
          if (invoiceTotalAmount === null) throw new Error("Invoice state could not be verified.");
          const paidNow = await trx.selectFrom("serviceReceipts").select(db.fn.sum("amountPaid").as("paid")).where("invoiceId", "=", invoice.id).executeTakeFirst();
          const newPaid = Number(paidNow?.paid ?? 0);
          await trx.updateTable("serviceInvoices").set({ status: newPaid >= invoiceTotalAmount ? "paid" : "partially_paid" }).where("id", "=", invoice.id).execute();
        }
        return created;
      });
      result = { ok: true, id: String(receipt.id), documentNumber: receipt.receiptNumber, amountPaid: receipt.amountPaid, createdAt: receipt.createdAt };
    } else if (action === "cost.create") {
      const x = z.object({ category: z.string().trim().min(2).max(100), description: z.string().trim().min(3).max(500), amount: z.coerce.number().min(0), incurredOn: z.string(), vendor: z.string().max(160).optional(), notes: z.string().max(1000).optional() }).parse(payload);
      const row = await db.insertInto("businessCosts").values({ costReference: code("CST"), category: x.category, description: x.description, amount: x.amount, incurredOn: new Date(x.incurredOn), vendor: x.vendor || null, notes: x.notes || null, createdBy: user.id }).returning(["id", "costReference"]).executeTakeFirstOrThrow();
      result = { ok: true, id: String(row.id), documentNumber: row.costReference };
    } else if (action === "gallery.add") {
      const x = z.object({ imageUrl: z.string().trim().min(1).max(2000).refine(value => value.startsWith("https://") || value.startsWith("/_cdn/"), "Media must be an HTTPS URL or a Floot uploaded asset path"), mediaType: z.enum(["image","video"]).default("image"), caption: z.string().max(200).optional(), altText: z.string().trim().min(3).max(200), targetUrl: z.string().trim().url().refine(isSafeExternalUrl, "Target links must use HTTP or HTTPS.").optional().or(z.literal("")), sortOrder: z.coerce.number().int().min(0).max(10000).optional() }).parse(payload);
      const row = await db.insertInto("homepageGallery").values({ imageUrl: x.imageUrl, mediaType: x.mediaType, caption: x.caption || null, altText: x.altText, targetUrl: x.targetUrl || null, sortOrder: x.sortOrder ?? 0, uploadedBy: user.id, active: true }).returning("id").executeTakeFirstOrThrow();
      result = { ok: true, id: String(row.id) };
    } else if (action === "gallery.remove") {
      if (user.role !== "super_admin") return new Response(superjson.stringify({ error: "Admin deletions require Super Admin approval. Use the Delete action." }), { status: 403 });
      const x = z.object({ id: z.string().regex(/^\d+$/) }).parse(payload);
      await db.updateTable("homepageGallery").set({ active: false }).where("id", "=", x.id).execute();
      result = { ok: true, id: x.id };
    } else if (action === "settings.homepage") {
      const x = z.object({
        headline: z.string().trim().min(5).max(140),
        intro: z.string().trim().min(10).max(500),
        heroImage: z.string().trim().min(1).max(1000),
        phone: z.string().trim().min(7).max(40),
        email: z.string().trim().max(200).optional(),
        address: z.string().trim().max(500).optional(),
        announcement: z.string().trim().max(500).optional(),
        news: z.string().trim().max(1500).optional(),
      }).parse(payload);
      if (user.role === "admin") {
        const current = await db.selectFrom("appSettings").select("value").where("key", "=", "homepage_content").executeTakeFirst();
        const requestRow = await db.insertInto("dataChangeRequests").values({ entityType: "appSettings", entityId: 0, beforeData: (current?.value || {}) as any, proposedData: x as any, reason: "Homepage content change submitted by Admin for Super Admin approval.", requestedBy: user.id, status: "pending" }).returning("id").executeTakeFirstOrThrow();
        const reviewers = await db.selectFrom("users").select("id").where("role", "=", "super_admin").execute();
        await Promise.allSettled(reviewers.map(reviewer => sendBusinessNotification({ userId: reviewer.id, subject: "Homepage configuration approval required", message: `Admin ${user.displayName} submitted homepage content changes. Request #${requestRow.id} is waiting in Data Approvals.` })));
        result = { ok: true, pendingApproval: true, requestId: String(requestRow.id), message: "Homepage changes submitted for Super Admin approval." };
      } else {
        await db.insertInto("appSettings").values({ key: "homepage_content", value: x, updatedAt: new Date() })
          .onConflict(oc => oc.column("key").doUpdateSet({ value: x, updatedAt: new Date() })).execute();
        result = { ok: true, message: "Homepage content updated." };
      }
    } else if (action === "settings.vat") {
      const x = z.object({ enabled: z.boolean(), vatRate: z.coerce.number().min(0).max(100) }).parse(payload);
      if (user.role === "admin") {
        const current = await db.selectFrom("appSettings").select("value").where("key", "=", "invoice_tax_config").executeTakeFirst();
        const requestRow = await db.insertInto("dataChangeRequests").values({ entityType: "appSettings", entityId: 1, beforeData: (current?.value || {}) as any, proposedData: x as any, reason: "Invoice VAT configuration submitted by Admin for Super Admin approval.", requestedBy: user.id, status: "pending" }).returning("id").executeTakeFirstOrThrow();
        const reviewers = await db.selectFrom("users").select("id").where("role", "=", "super_admin").execute();
        await Promise.allSettled(reviewers.map(reviewer => sendBusinessNotification({ userId: reviewer.id, subject: "VAT configuration approval required", message: `Admin ${user.displayName} submitted an invoice VAT configuration change. Request #${requestRow.id} is waiting in Data Approvals.` })));
        result = { ok: true, pendingApproval: true, requestId: String(requestRow.id), message: "VAT settings submitted for Super Admin approval." };
      } else {
        await db.insertInto("appSettings").values({ key: "invoice_tax_config", value: x, updatedAt: new Date() }).onConflict(oc => oc.column("key").doUpdateSet({ value: x, updatedAt: new Date() })).execute();
        result = { ok: true, message: "VAT settings updated." };
      }
    } else if (action === "settings.emailFrom") {
      const x = z.object({ sender: z.string().trim().min(5).max(200) }).parse(payload);
      if (!/^[^<>\s]+@[^<>\s]+\.[^<>\s]+$/.test(x.sender.replace(/^.*<|>.*$/g, ""))) throw new Error("Enter a valid sender address on a domain verified in Floot's Email tab.");
      if (user.role === "admin") {
        const current = await db.selectFrom("appSettings").select("value").where("key", "=", "email_from").executeTakeFirst();
        const requestRow = await db.insertInto("dataChangeRequests").values({ entityType: "appSettings", entityId: 2, beforeData: { sender: current?.value ?? "" } as any, proposedData: { sender: x.sender } as any, reason: "Email sender configuration submitted by Admin for Super Admin approval.", requestedBy: user.id, status: "pending" }).returning("id").executeTakeFirstOrThrow();
        const reviewers = await db.selectFrom("users").select("id").where("role", "=", "super_admin").execute();
        await Promise.allSettled(reviewers.map(reviewer => sendBusinessNotification({ userId: reviewer.id, subject: "Email sender approval required", message: `Admin ${user.displayName} submitted a new email sender configuration. Request #${requestRow.id} is waiting in Data Approvals.` })));
        result = { ok: true, pendingApproval: true, requestId: String(requestRow.id), message: "Email sender settings submitted for Super Admin approval." };
      } else {
        await db.insertInto("appSettings").values({ key: "email_from", value: x.sender, updatedAt: new Date() }).onConflict(oc => oc.column("key").doUpdateSet({ value: x.sender, updatedAt: new Date() })).execute();
        result = { ok: true, message: "Email sender updated." };
      }
    }
    await db.insertInto("auditLogs").values({ actorId: user.id, action, entityType: action.split(".")[0], entityId: result.id ? String(result.id) : null, details: payload as any }).execute();
    return new Response(superjson.stringify(result), { status: 201, headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("Finance/admin operation failed", error);
    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to complete operation." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
  }
}
