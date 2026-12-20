import { db } from "../../helpers/db";
import { sql } from "kysely";
import { createHash, timingSafeEqual } from "crypto";
import superjson from "superjson";
import { schema } from "./reset_password_POST.schema";
import { generatePasswordHash } from "../../helpers/generatePasswordHash";

const MAX_ATTEMPTS_PER_CODE = 5;

   10	// Same function in request_password_reset_POST: keep the two in step.
   11	function hashResetCode(userId: number, code: string): string {
   12	  return createHash("sha256").update(`${userId}:${code}`).digest("hex");
   13	}
   14	
   15	function invalidCode() {
   16	  return new Response(
   17	    superjson.stringify({
   18	      message: "That code is wrong or has expired. Request a new one.",
   19	    }),
   20	    { status: 400, headers: { "Content-Type": "application/json" } }
   21	  );
   22	}
   23	
   24	export async function handle(request: Request) {
   25	  try {
   26	    const json = superjson.parse(await request.text());
   27	    const { email, code, newPassword } = schema.parse(json);
   28	    const normalizedEmail = email.trim().toLowerCase();
   29	    const now = new Date();
   30	
   31	    const user = await db
   32	      .selectFrom("users")
   33	      .select(["id"])
   34	      .where(sql`LOWER(users.email)`, "=", normalizedEmail)
   35	      .orderBy("id")
   36	      .executeTakeFirst();
   37	    if (!user) return invalidCode();
   38	
   39	    const outcome = await db.transaction().execute(async (trx) => {
   40	      const row = await trx
   41	        .selectFrom("passwordResetCodes")
   42	        .select(["id", "codeHash", "expiresAt", "attempts"])
   43	        .where("userId", "=", user.id)
   44	        .where("usedAt", "is", null)
   45	        .orderBy("createdAt", "desc")
   46	        .limit(1)
   47	        .forUpdate()
   48	        .executeTakeFirst();
   49	
   50	      if (
   51	        !row ||
   52	        new Date(row.expiresAt) <= now ||
   53	        row.attempts >= MAX_ATTEMPTS_PER_CODE
   54	      ) {
   55	        return "invalid" as const;
   56	      }
   57	
   58	      const expected = Buffer.from(row.codeHash, "hex");
   59	      const actual = Buffer.from(hashResetCode(user.id, code.replace(/\s/g, "")), "hex");
   60	      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
   61	        await trx
   62	          .updateTable("passwordResetCodes")
   63	          .set({ attempts: row.attempts + 1 })
   64	          .where("id", "=", row.id)
   65	          .execute();
   66	        return "invalid" as const;
   67	      }
   68	
   69	      const passwordHash = await generatePasswordHash(newPassword);
   70	      await trx
   71	        .insertInto("userPasswords")
   72	        .values({ userId: user.id, passwordHash })
   73	        .onConflict((oc) => oc.column("userId").doUpdateSet({ passwordHash }))
   74	        .execute();
   75	      await trx
   76	        .updateTable("passwordResetCodes")
   77	        .set({ usedAt: now })
   78	        .where("id", "=", row.id)
   79	        .execute();
   80	      // Sign out everywhere, and lift a login lockout from earlier attempts.
   81	      await trx.deleteFrom("sessions").where("userId", "=", user.id).execute();
   82	      await trx
   83	        .deleteFrom("loginAttempts")
   84	        .where(sql`LOWER(email)`, "=", normalizedEmail)
   85	        .where("success", "=", false)
   86	        .execute();
   87	      return "ok" as const;
   88	    });
   89	
   90	    if (outcome === "invalid") return invalidCode();
   91	    return new Response(superjson.stringify({ ok: true }), {
   92	      headers: { "Content-Type": "application/json" },
   93	    });
   94	  } catch (error: unknown) {
   95	    console.error("Password reset error:", error);
   96	    const message =
   97	      error instanceof Error ? error.message : "Could not reset the password";
   98	    return new Response(superjson.stringify({ message }), {
   99	      status: 400,
  100	      headers: { "Content-Type": "application/json" },
  101	    });
  102	  }
  103	}
  104	

