import superjson from "superjson";
import { z } from "zod";
import { db } from "../../helpers/db";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../../helpers/httpErrors";
import { generatePasswordHash } from "../../helpers/generatePasswordHash";

const schema = z.object({ password: z.string().min(12).max(100) });

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const { password } = schema.parse(superjson.parse(await request.text()));
    const passwordHash = await generatePasswordHash(password);
    await db.transaction().execute(async (trx) => {
      await trx.updateTable("userPasswords").set({ passwordHash, createdAt: new Date() }).where("userId", "=", user.id).execute();
      await trx.updateTable("users").set({ mustChangePassword: false, updatedAt: new Date() }).where("id", "=", user.id).execute();
      await trx.insertInto("auditLogs").values({ actorId: user.id, action: "account.temporary_password_changed", entityType: "user", entityId: user.id, details: {} }).execute();
    });
    return new Response(superjson.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to change password." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
  }
}

