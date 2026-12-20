import superjson from "superjson";
import { z } from "zod";
import { db } from "../../helpers/db";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../../helpers/httpErrors";
import { generatePasswordHash } from "../../helpers/generatePasswordHash";

const schema = z.object({ password: z.string().min(12).max(100) });

   10	export async function handle(request: Request) {
   11	  try {
   12	    const { user } = await getServerUserSession(request);
   13	    const { password } = schema.parse(superjson.parse(await request.text()));
   14	    const passwordHash = await generatePasswordHash(password);
   15	    await db.transaction().execute(async (trx) => {
   16	      await trx.updateTable("userPasswords").set({ passwordHash, createdAt: new Date() }).where("userId", "=", user.id).execute();
   17	      await trx.updateTable("users").set({ mustChangePassword: false, updatedAt: new Date() }).where("id", "=", user.id).execute();
   18	      await trx.insertInto("auditLogs").values({ actorId: user.id, action: "account.temporary_password_changed", entityType: "user", entityId: user.id, details: {} }).execute();
   19	    });
   20	    return new Response(superjson.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
   21	  } catch (error) {
   22	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to change password." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   23	  }
   24	}

