// floot:external — invoked through the public admin-onboard route alias in endpoints/admin-onboard_POST.ts.
import { randomBytes } from "crypto";
import superjson from "superjson";
import { db } from "../../helpers/db";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { generatePasswordHash } from "../../helpers/generatePasswordHash";
import { sendBusinessNotification } from "../../helpers/sendBusinessNotification";
import { getHttpErrorStatus } from "../../helpers/httpErrors";
import { z } from "zod";
   10	
   11	const inputSchema = z.object({
   12	  accountType: z.enum(["customer", "engineer", "admin", "super_admin"]),
   13	  customerType: z.enum(["individual", "organization"]).optional(),
   14	  name: z.string().trim().min(2).max(160),
   15	  email: z.string().trim().email().max(200),
   16	  phone: z.string().trim().min(7).max(40),
   17	  address: z.string().trim().min(5).max(500),
   18	  organizationName: z.string().trim().max(160).optional(),
   19	  contactPerson: z.string().trim().max(160).optional(),
   20	});
   21	
   22	function makeCode(prefix: string) {
   23	  return `SIT-${prefix}-${new Date().getFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
   24	}
   25	
   26	export async function handle(request: Request) {
   27	  try {
   28	    const { user: actor } = await getServerUserSession(request);
   29	    if (actor.role !== "admin" && actor.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
   30	    const input = inputSchema.parse(superjson.parse(await request.text()));
   31	    if (input.accountType === "super_admin" && actor.role !== "super_admin") {
   32	      const existingSuperAdmin = await db.selectFrom("users").select("id").where("role", "=", "super_admin").executeTakeFirst();
   33	      if (existingSuperAdmin) return new Response(superjson.stringify({ error: "Only a Super Admin can create another Super Admin account." }), { status: 403 });
   34	    }
   35	    const email = input.email.toLowerCase();
   36	    const existing = await db.selectFrom("users").select("id").where("email", "=", email).executeTakeFirst();
   37	    if (existing) return new Response(superjson.stringify({ error: "An account already exists for this email address." }), { status: 409 });
   38	
   39	    const temporaryPassword = randomBytes(12).toString("base64url") + "A7!";
   40	    const passwordHash = await generatePasswordHash(temporaryPassword);
   41	    const accountCode = makeCode(input.accountType === "customer" ? "CUS" : input.accountType === "engineer" ? "ENG" : "ADM");
   42	    const result = await db.transaction().execute(async trx => {
   43	      const createdUser = await trx.insertInto("users").values({
   44	        displayName: input.name, email, phone: input.phone, address: input.address, accountCode,
   45	        role: input.accountType === "customer" ? "user" : input.accountType, mustChangePassword: true,
   46	      }).returning(["id", "email", "displayName", "role"]).executeTakeFirstOrThrow();
   47	      await trx.insertInto("userPasswords").values({ userId: createdUser.id, passwordHash }).execute();
   48	      let customerId: string | null = null;
   49	      if (input.accountType === "customer") {
   50	        const type = input.customerType ?? "individual";
   51	        const company = type === "organization" ? (input.organizationName?.trim() || input.name) : null;
   52	        const customer = await trx.insertInto("customers").values({
   53	          userId: createdUser.id, name: type === "organization" ? company! : input.name, company,
   54	          contactPerson: type === "organization" ? (input.contactPerson?.trim() || input.name) : null,
   55	          customerType: type, customerCode: accountCode, email, phone: input.phone, address: input.address, status: "active",
   56	        }).returning("id").executeTakeFirstOrThrow();
   57	        customerId = String(customer.id);
   58	      }
   59	      await trx.insertInto("auditLogs").values({ actorId: actor.id, action: "account.onboarded", entityType: input.accountType, entityId: createdUser.id, details: { accountCode, email, role: createdUser.role } }).execute();
   60	      return { createdUser, customerId };
   61	    });
   62	
   63	    const appUrl = "https://softinfotech.floot.app";
   64	    const mobileSettings = await db.selectFrom("appSettings").select("value").where("key", "=", "app_download_links").executeTakeFirst();
   65	    const links = mobileSettings?.value && typeof mobileSettings.value === "object" ? mobileSettings.value as Record<string, string> : {};
   66	    const mobileText = [
   67	      links.ios ? `iOS app: ${links.ios}` : "iPhone/iPad: open the web portal in Safari and use Share → Add to Home Screen.",
   68	      links.android ? `Android app: ${links.android}` : "Android: open the web portal in Chrome and use Install app / Add to Home Screen.",
   69	      (!links.ios || !links.android) ? "Official App Store / Google Play download links will be added when the native apps are published." : "",
   70	    ].filter(Boolean).join("\n");
   71	    const message = `Hello ${input.name},\n\nYour Soft Information Technology Ltd ${input.accountType.replace("_", " ")} account is ready.\nAccount ID: ${accountCode}\nEmail: ${email}\nTemporary password: ${temporaryPassword}\n\nSign in: ${appUrl}/login\nPortal: ${appUrl}\n\n${mobileText}\n\nYou must change your temporary password at first sign-in. Keep these credentials private.`;
   72	    const delivery = await sendBusinessNotification({ userId: result.createdUser.id, phone: input.phone, email, subject: "Your Soft Information Technology Ltd portal account", message, sensitive: true });
   73	    return new Response(superjson.stringify({
   74	      ok: true, accountId: accountCode, userId: String(result.createdUser.id), customerId: result.customerId,
   75	      temporaryPassword, emailSent: delivery.email === "sent", whatsappSent: delivery.whatsapp === "sent",
   76	      emailNotice: delivery.email === "sent" ? null : delivery.email,
   77	      whatsappNotice: delivery.whatsapp === "sent" ? null : delivery.whatsapp,
   78	      mustChangePassword: true,
   79	    }), { status: 201, headers: { "Content-Type": "application/json" } });
   80	  } catch (error) {
   81	    console.error("Account onboarding failed", error);
   82	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to onboard account." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   83	  }
   84	}
   85	

