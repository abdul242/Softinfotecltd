import { db } from "../../helpers/db";
import { sql } from "kysely";
import { createHash, randomInt } from "crypto";
import { sendEmail } from "@floot/email";
import superjson from "superjson";
import { schema } from "./request_password_reset_POST.schema";

// Who the code comes from. Until an email domain is verified in the Email tab,
// Floot sends from its own domain (keeping the display name) and delivers ONLY
   10	// to the project owner, so the owner can always reset their own account. Once
   11	// a domain is verified, change the address to one on that domain so every user
   12	// receives their own code.
   13	const RESET_EMAIL_FROM = "Account <noreply@example.com>";
   14	
   15	const CODE_TTL_MINUTES = 15;
   16	const MAX_CODES_PER_HOUR = 3;
   17	
   18	// The address is stored data, so it is escaped before it goes into HTML.
   19	function escapeHtml(value: string): string {
   20	  return value
   21	    .replace(/&/g, "&amp;")
   22	    .replace(/</g, "&lt;")
   23	    .replace(/>/g, "&gt;")
   24	    .replace(/"/g, "&quot;");
   25	}
   26	
   27	// Same function in reset_password_POST: keep the two in step.
   28	function hashResetCode(userId: number, code: string): string {
   29	  return createHash("sha256").update(`${userId}:${code}`).digest("hex");
   30	}
   31	
   32	export async function handle(request: Request) {
   33	  try {
   34	    const json = superjson.parse(await request.text());
   35	    const { email } = schema.parse(json);
   36	    const normalizedEmail = email.trim().toLowerCase();
   37	    const now = new Date();
   38	
   39	    const user = await db
   40	      .selectFrom("users")
   41	      .select(["id", "email"])
   42	      .where(sql`LOWER(users.email)`, "=", normalizedEmail)
   43	      .orderBy("id")
   44	      .executeTakeFirst();
   45	
   46	    if (user) {
   47	      const recent = await db
   48	        .selectFrom("passwordResetCodes")
   49	        .select(db.fn.countAll<number>().as("count"))
   50	        .where("userId", "=", user.id)
   51	        .where("createdAt", ">=", new Date(now.getTime() - 60 * 60 * 1000))
   52	        .executeTakeFirst();
   53	
   54	      if (Number(recent?.count ?? 0) < MAX_CODES_PER_HOUR) {
   55	        const code = randomInt(0, 100_000_000).toString().padStart(8, "0");
   56	
   57	        await db.transaction().execute(async (trx) => {
   58	          // Only the newest code works.
   59	          await trx
   60	            .updateTable("passwordResetCodes")
   61	            .set({ usedAt: now })
   62	            .where("userId", "=", user.id)
   63	            .where("usedAt", "is", null)
   64	            .execute();
   65	          await trx
   66	            .insertInto("passwordResetCodes")
   67	            .values({
   68	              userId: user.id,
   69	              codeHash: hashResetCode(user.id, code),
   70	              expiresAt: new Date(now.getTime() + CODE_TTL_MINUTES * 60 * 1000),
   71	            })
   72	            .execute();
   73	        });
   74	
   75	        const text = `Your password reset code for ${user.email} is ${code}\n\nIt expires in ${CODE_TTL_MINUTES} minutes. If you did not ask to reset your password, ignore this email.`;
   76	        const result = await sendEmail({
   77	          from: RESET_EMAIL_FROM,
   78	          to: user.email,
   79	          subject: "Your password reset code",
   80	          text,
   81	          html: `<p>Your password reset code for <strong>${escapeHtml(user.email)}</strong> is:</p><p style="font-size:28px;font-weight:600;letter-spacing:4px;font-family:monospace">${code}</p><p>It expires in ${CODE_TTL_MINUTES} minutes. If you did not ask to reset your password, ignore this email.</p>`,
   82	        });
   83	        if (!result.ok) {
   84	          console.error(
   85	            "Password reset email failed:",
   86	            result.error.code,
   87	            result.error.message
   88	          );
   89	        }
   90	      }
   91	    }
   92	
   93	    // The same answer whether or not the account exists.
   94	    return new Response(superjson.stringify({ ok: true }), {
   95	      headers: { "Content-Type": "application/json" },
   96	    });
   97	  } catch (error: unknown) {
   98	    console.error("Password reset request error:", error);
   99	    return new Response(
  100	      superjson.stringify({ message: "Could not send a reset code" }),
  101	      { status: 400, headers: { "Content-Type": "application/json" } }
  102	    );
  103	  }
  104	}
  105	

