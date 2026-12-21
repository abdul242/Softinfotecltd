// floot:external — invoked through the public admin-onboard route alias in endpoints/admin-onboard_POST.ts.
import { randomBytes } from "crypto";
import superjson from "superjson";
import { db } from "../../helpers/db";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { generatePasswordHash } from "../../helpers/generatePasswordHash";
import { sendBusinessNotification } from "../../helpers/sendBusinessNotification";
import { getHttpErrorStatus } from "../../helpers/httpErrors";
import { z } from "zod";

const inputSchema = z.object({
  accountType: z.enum(["customer", "engineer", "admin", "super_admin"]),
  customerType: z.enum(["individual", "organization"]).optional(),
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().min(7).max(40),
  address: z.string().trim().min(5).max(500),
  organizationName: z.string().trim().max(160).optional(),
  contactPerson: z.string().trim().max(160).optional(),
});

function makeCode(prefix: string) {
  return `SIT-${prefix}-${new Date().getFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export async function handle(request: Request) {
  try {
    const { user: actor } = await getServerUserSession(request);
    if (actor.role !== "admin" && actor.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
    const input = inputSchema.parse(superjson.parse(await request.text()));
    if (input.accountType === "super_admin" && actor.role !== "super_admin") {
      const existingSuperAdmin = await db.selectFrom("users").select("id").where("role", "=", "super_admin").executeTakeFirst();
      if (existingSuperAdmin) return new Response(superjson.stringify({ error: "Only a Super Admin can create another Super Admin account." }), { status: 403 });
    }
    const email = input.email.toLowerCase();
    const existing = await db.selectFrom("users").select("id").where("email", "=", email).executeTakeFirst();
    if (existing) return new Response(superjson.stringify({ error: "An account already exists for this email address." }), { status: 409 });

    const temporaryPassword = randomBytes(12).toString("base64url") + "A7!";
    const passwordHash = await generatePasswordHash(temporaryPassword);
    const accountCode = makeCode(input.accountType === "customer" ? "CUS" : input.accountType === "engineer" ? "ENG" : "ADM");
    const result = await db.transaction().execute(async trx => {
      const createdUser = await trx.insertInto("users").values({
        displayName: input.name, email, phone: input.phone, address: input.address, accountCode,
        role: input.accountType === "customer" ? "user" : input.accountType, mustChangePassword: true,
      }).returning(["id", "email", "displayName", "role"]).executeTakeFirstOrThrow();
      await trx.insertInto("userPasswords").values({ userId: createdUser.id, passwordHash }).execute();
      let customerId: string | null = null;
      if (input.accountType === "customer") {
        const type = input.customerType ?? "individual";
        const company = type === "organization" ? (input.organizationName?.trim() || input.name) : null;
        const customer = await trx.insertInto("customers").values({
          userId: createdUser.id, name: type === "organization" ? company! : input.name, company,
          contactPerson: type === "organization" ? (input.contactPerson?.trim() || input.name) : null,
          customerType: type, customerCode: accountCode, email, phone: input.phone, address: input.address, status: "active",
        }).returning("id").executeTakeFirstOrThrow();
        customerId = String(customer.id);
      }
      await trx.insertInto("auditLogs").values({ actorId: actor.id, action: "account.onboarded", entityType: input.accountType, entityId: createdUser.id, details: { accountCode, email, role: createdUser.role } }).execute();
      return { createdUser, customerId };
    });

    const appUrl = "https://softinfotech.floot.app";
    const mobileSettings = await db.selectFrom("appSettings").select("value").where("key", "=", "app_download_links").executeTakeFirst();
    const links = mobileSettings?.value && typeof mobileSettings.value === "object" ? mobileSettings.value as Record<string, string> : {};
    const mobileText = [
      links.ios ? `iOS app: ${links.ios}` : "iPhone/iPad: open the web portal in Safari and use Share → Add to Home Screen.",
      links.android ? `Android app: ${links.android}` : "Android: open the web portal in Chrome and use Install app / Add to Home Screen.",
      (!links.ios || !links.android) ? "Official App Store / Google Play download links will be added when the native apps are published." : "",
    ].filter(Boolean).join("\n");
    const message = `Hello ${input.name},\n\nYour Soft Information Technology Ltd ${input.accountType.replace("_", " ")} account is ready.\nAccount ID: ${accountCode}\nEmail: ${email}\nTemporary password: ${temporaryPassword}\n\nSign in: ${appUrl}/login\nPortal: ${appUrl}\n\n${mobileText}\n\nYou must change your temporary password at first sign-in. Keep these credentials private.`;
    const delivery = await sendBusinessNotification({ userId: result.createdUser.id, phone: input.phone, email, subject: "Your Soft Information Technology Ltd portal account", message, sensitive: true });
    return new Response(superjson.stringify({
      ok: true, accountId: accountCode, userId: String(result.createdUser.id), customerId: result.customerId,
      temporaryPassword, emailSent: delivery.email === "sent", whatsappSent: delivery.whatsapp === "sent",
      emailNotice: delivery.email === "sent" ? null : delivery.email,
      whatsappNotice: delivery.whatsapp === "sent" ? null : delivery.whatsapp,
      mustChangePassword: true,
    }), { status: 201, headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("Account onboarding failed", error);
    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to onboard account." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
  }
}
