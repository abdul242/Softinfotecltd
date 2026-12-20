import superjson from "superjson";
import { randomBytes } from "crypto";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";
import { calculateInvoiceTotals } from "../helpers/invoiceMath";
import { getHttpErrorStatus } from "../helpers/httpErrors";

   10	const base = z.object({ action: z.enum(["invoice.create", "receipt.create", "cost.create", "gallery.add", "gallery.remove", "settings.emailFrom", "settings.homepage", "settings.vat"]), payload: z.record(z.string(), z.unknown()) });
   11	const code = (prefix: string) => `SIT-${prefix}-${new Date().getFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
   12	
   13	export async function handle(request: Request) {
   14	  try {
   15	    const { user } = await getServerUserSession(request);
   16	    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
   17	    const { action, payload } = base.parse(superjson.parse(await request.text()));
   18	    let result: Record<string, unknown> = { ok: true };
   19	    if (action === "invoice.create") {
   20	      const x = z.object({ serviceRequestId: z.string().regex(/^\d+$/), items: z.array(z.object({ description: z.string().trim().min(2).max(300), quantity: z.coerce.number().positive().max(100000), unitPrice: z.coerce.number().min(0).max(1000000000) })).min(1).max(100), discountAmount: z.coerce.number().min(0).default(0), dueDate: z.string().optional(), notes: z.string().max(1000).optional() }).parse(payload);
   21	      const requestRow = await db.selectFrom("serviceRequests").select(["id", "customerId"]).where("id", "=", x.serviceRequestId).executeTakeFirst();
   22	      if (!requestRow || !requestRow.customerId) throw new Error("Selected work item is not linked to a customer.");
   23	      const exists = await db.selectFrom("serviceInvoices").select("id").where("serviceRequestId", "=", x.serviceRequestId).executeTakeFirst();
   24	      if (exists) throw new Error("An invoice already exists for this service request. Record additional payments against the existing invoice.");
   25	      const taxSetting = await db.selectFrom("appSettings").select("value").where("key", "=", "invoice_tax_config").executeTakeFirst();
   26	      const taxConfig = taxSetting?.value && typeof taxSetting.value === "object" ? taxSetting.value as any : { enabled: true, vatRate: 7.5 };
   27	      const vatRate = taxConfig.enabled === false ? 0 : Math.max(0, Math.min(100, Number(taxConfig.vatRate ?? 7.5)));
   28	      const invoiceNumber = code("INV");
   29	      const totals = calculateInvoiceTotals(x.items, x.discountAmount, { enabled: taxConfig.enabled !== false, vatRate });
   30	      const invoice = await db.transaction().execute(async trx => {
   31	        const created = await trx.insertInto("serviceInvoices").values({ invoiceNumber, serviceRequestId: x.serviceRequestId, customerId: requestRow.customerId!, description: x.items.map(item => item.description).join("; ").slice(0, 500), ...totals, dueDate: x.dueDate ? new Date(x.dueDate) : null, notes: x.notes || null, createdBy: user.id, status: "issued" }).returning(["id", "invoiceNumber", "totalAmount"]).executeTakeFirstOrThrow();
   32	        await trx.insertInto("serviceInvoiceItems").values(x.items.map(item => ({ invoiceId: created.id, description: item.description, quantity: item.quantity, unitPrice: item.unitPrice, lineTotal: item.quantity * item.unitPrice }))).execute();
   33	        return created;
   34	      });
   35	      result = { ok: true, id: String(invoice.id), documentNumber: invoice.invoiceNumber, totalAmount: invoice.totalAmount };
   36	    } else if (action === "receipt.create") {
   37	      const x = z.object({ serviceRequestId: z.string().regex(/^\d+$/), invoiceId: z.string().regex(/^\d+$/).optional(), amountPaid: z.coerce.number().positive(), paymentMethod: z.enum(["cash", "bank_transfer", "pos", "card", "other"]), paymentReference: z.string().max(160).optional() }).parse(payload);
   38	      const requestRow = await db.selectFrom("serviceRequests").select(["id", "customerId"]).where("id", "=", x.serviceRequestId).executeTakeFirst();
   39	      if (!requestRow || !requestRow.customerId) throw new Error("Selected work item is not linked to a customer.");
   40	      let invoice: any = null;
   41	      if (x.invoiceId) {
   42	        const found = await db.selectFrom("serviceInvoices").selectAll().where("id", "=", x.invoiceId).executeTakeFirst();
   43	        if (!found) throw new Error("Invoice not found.");
   44	        if (String(found.serviceRequestId) !== x.serviceRequestId || String(found.customerId) !== String(requestRow.customerId)) throw new Error("The selected invoice does not belong to this customer and work item.");
   45	        invoice = found as any;
   46	      }
   47	      const receiptNumber = code("RCT");
   48	      const receipt = await db.transaction().execute(async trx => {
   49	        if (invoice) {
   50	          const paid = await trx.selectFrom("serviceReceipts").select(db.fn.sum("amountPaid").as("paid")).where("invoiceId", "=", invoice!.id).executeTakeFirst();
   51	          const outstanding = Number(invoice!.totalAmount) - Number(paid?.paid ?? 0);
   52	          if (x.amountPaid > outstanding + 0.001) throw new Error("Payment exceeds the outstanding invoice balance.");
   53	        }
   54	        const created = await trx.insertInto("serviceReceipts").values({ receiptNumber, invoiceId: invoice?.id ?? null, serviceRequestId: requestRow.id, customerId: requestRow.customerId!, amountPaid: x.amountPaid, paymentMethod: x.paymentMethod, paymentReference: x.paymentReference || null, receivedBy: user.id }).returning(["id", "receiptNumber", "amountPaid", "createdAt"]).executeTakeFirstOrThrow();
   55	        if (invoice) {
   56	          const paidNow = await trx.selectFrom("serviceReceipts").select(db.fn.sum("amountPaid").as("paid")).where("invoiceId", "=", invoice.id).executeTakeFirst();
   57	          const newPaid = Number(paidNow?.paid ?? 0);
   58	          await trx.updateTable("serviceInvoices").set({ status: newPaid >= Number(invoice.totalAmount) ? "paid" : "partially_paid" }).where("id", "=", invoice.id).execute();
   59	        }
   60	        return created;
   61	      });
   62	      result = { ok: true, id: String(receipt.id), documentNumber: receipt.receiptNumber, amountPaid: receipt.amountPaid, createdAt: receipt.createdAt };
   63	    } else if (action === "cost.create") {
   64	      const x = z.object({ category: z.string().trim().min(2).max(100), description: z.string().trim().min(3).max(500), amount: z.coerce.number().min(0), incurredOn: z.string(), vendor: z.string().max(160).optional(), notes: z.string().max(1000).optional() }).parse(payload);
   65	      const row = await db.insertInto("businessCosts").values({ costReference: code("CST"), category: x.category, description: x.description, amount: x.amount, incurredOn: new Date(x.incurredOn), vendor: x.vendor || null, notes: x.notes || null, createdBy: user.id }).returning(["id", "costReference"]).executeTakeFirstOrThrow();
   66	      result = { ok: true, id: String(row.id), documentNumber: row.costReference };
   67	    } else if (action === "gallery.add") {
   68	      const x = z.object({ imageUrl: z.string().trim().min(1).max(2000).refine(value => value.startsWith("https://") || value.startsWith("/_cdn/"), "Media must be an HTTPS URL or a Floot uploaded asset path"), mediaType: z.enum(["image","video"]).default("image"), caption: z.string().max(200).optional(), altText: z.string().trim().min(3).max(200), targetUrl: z.string().url().optional().or(z.literal("")), sortOrder: z.coerce.number().int().min(0).max(10000).optional() }).parse(payload);
   69	      const row = await db.insertInto("homepageGallery").values({ imageUrl: x.imageUrl, mediaType: x.mediaType, caption: x.caption || null, altText: x.altText, targetUrl: x.targetUrl || null, sortOrder: x.sortOrder ?? 0, uploadedBy: user.id, active: true }).returning("id").executeTakeFirstOrThrow();
   70	      result = { ok: true, id: String(row.id) };
   71	    } else if (action === "gallery.remove") {
   72	      if (user.role !== "super_admin") return new Response(superjson.stringify({ error: "Admin deletions require Super Admin approval. Use the Delete action." }), { status: 403 });
   73	      const x = z.object({ id: z.string().regex(/^\d+$/) }).parse(payload);
   74	      await db.updateTable("homepageGallery").set({ active: false }).where("id", "=", x.id).execute();
   75	      result = { ok: true, id: x.id };
   76	    } else if (action === "settings.homepage") {
   77	      const x = z.object({
   78	        headline: z.string().trim().min(5).max(140),
   79	        intro: z.string().trim().min(10).max(500),
   80	        heroImage: z.string().trim().min(1).max(1000),
   81	        phone: z.string().trim().min(7).max(40),
   82	        email: z.string().trim().max(200).optional(),
   83	        address: z.string().trim().max(500).optional(),
   84	        announcement: z.string().trim().max(500).optional(),
   85	        news: z.string().trim().max(1500).optional(),
   86	      }).parse(payload);
   87	      if (user.role === "admin") {
   88	        const current = await db.selectFrom("appSettings").select("value").where("key", "=", "homepage_content").executeTakeFirst();
   89	        const requestRow = await db.insertInto("dataChangeRequests").values({ entityType: "appSettings", entityId: 0, beforeData: (current?.value || {}) as any, proposedData: x as any, reason: "Homepage content change submitted by Admin for Super Admin approval.", requestedBy: user.id, status: "pending" }).returning("id").executeTakeFirstOrThrow();
   90	        const reviewers = await db.selectFrom("users").select("id").where("role", "=", "super_admin").execute();
   91	        await Promise.allSettled(reviewers.map(reviewer => sendBusinessNotification({ userId: reviewer.id, subject: "Homepage configuration approval required", message: `Admin ${user.displayName} submitted homepage content changes. Request #${requestRow.id} is waiting in Data Approvals.` })));
   92	        result = { ok: true, pendingApproval: true, requestId: String(requestRow.id), message: "Homepage changes submitted for Super Admin approval." };
   93	      } else {
   94	        await db.insertInto("appSettings").values({ key: "homepage_content", value: x, updatedAt: new Date() })
   95	          .onConflict(oc => oc.column("key").doUpdateSet({ value: x, updatedAt: new Date() })).execute();
   96	        result = { ok: true, message: "Homepage content updated." };
   97	      }
   98	    } else if (action === "settings.vat") {
   99	      const x = z.object({ enabled: z.boolean(), vatRate: z.coerce.number().min(0).max(100) }).parse(payload);
  100	      if (user.role === "admin") {
  101	        const current = await db.selectFrom("appSettings").select("value").where("key", "=", "invoice_tax_config").executeTakeFirst();
  102	        const requestRow = await db.insertInto("dataChangeRequests").values({ entityType: "appSettings", entityId: 1, beforeData: (current?.value || {}) as any, proposedData: x as any, reason: "Invoice VAT configuration submitted by Admin for Super Admin approval.", requestedBy: user.id, status: "pending" }).returning("id").executeTakeFirstOrThrow();
  103	        const reviewers = await db.selectFrom("users").select("id").where("role", "=", "super_admin").execute();
  104	        await Promise.allSettled(reviewers.map(reviewer => sendBusinessNotification({ userId: reviewer.id, subject: "VAT configuration approval required", message: `Admin ${user.displayName} submitted an invoice VAT configuration change. Request #${requestRow.id} is waiting in Data Approvals.` })));
  105	        result = { ok: true, pendingApproval: true, requestId: String(requestRow.id), message: "VAT settings submitted for Super Admin approval." };
  106	      } else {
  107	        await db.insertInto("appSettings").values({ key: "invoice_tax_config", value: x, updatedAt: new Date() }).onConflict(oc => oc.column("key").doUpdateSet({ value: x, updatedAt: new Date() })).execute();
  108	        result = { ok: true, message: "VAT settings updated." };
  109	      }
  110	    } else if (action === "settings.emailFrom") {
  111	      const x = z.object({ sender: z.string().trim().min(5).max(200) }).parse(payload);
  112	      if (!/^[^<>\s]+@[^<>\s]+\.[^<>\s]+$/.test(x.sender.replace(/^.*<|>.*$/g, ""))) throw new Error("Enter a valid sender address on a domain verified in Floot's Email tab.");
  113	      if (user.role === "admin") {
  114	        const current = await db.selectFrom("appSettings").select("value").where("key", "=", "email_from").executeTakeFirst();
  115	        const requestRow = await db.insertInto("dataChangeRequests").values({ entityType: "appSettings", entityId: 2, beforeData: { sender: current?.value ?? "" } as any, proposedData: { sender: x.sender } as any, reason: "Email sender configuration submitted by Admin for Super Admin approval.", requestedBy: user.id, status: "pending" }).returning("id").executeTakeFirstOrThrow();
  116	        const reviewers = await db.selectFrom("users").select("id").where("role", "=", "super_admin").execute();
  117	        await Promise.allSettled(reviewers.map(reviewer => sendBusinessNotification({ userId: reviewer.id, subject: "Email sender approval required", message: `Admin ${user.displayName} submitted a new email sender configuration. Request #${requestRow.id} is waiting in Data Approvals.` })));
  118	        result = { ok: true, pendingApproval: true, requestId: String(requestRow.id), message: "Email sender settings submitted for Super Admin approval." };
  119	      } else {
  120	        await db.insertInto("appSettings").values({ key: "email_from", value: x.sender, updatedAt: new Date() }).onConflict(oc => oc.column("key").doUpdateSet({ value: x.sender, updatedAt: new Date() })).execute();
  121	        result = { ok: true, message: "Email sender updated." };
  122	      }
  123	    }
  124	    await db.insertInto("auditLogs").values({ actorId: user.id, action, entityType: action.split(".")[0], entityId: result.id ? String(result.id) : null, details: payload as any }).execute();
  125	    return new Response(superjson.stringify(result), { status: 201, headers: { "Content-Type": "application/json" } });
  126	  } catch (error) {
  127	    console.error("Finance/admin operation failed", error);
  128	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to complete operation." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
  129	  }
  130	}
  131	

