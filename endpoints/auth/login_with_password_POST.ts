// adapt this to your database schema
import { db } from "../../helpers/db";
import { sql } from "kysely";
import { schema } from "./login_with_password_POST.schema";
import { compare } from "bcryptjs";
import { randomBytes } from "crypto";
import {
  setServerSession,
  SessionExpirationSeconds,
   10	} from "../../helpers/getSetServerSession";
   11	import { User } from "../../helpers/User";
   12	import superjson from "superjson";
   13	
   14	// Configuration constants
   15	const RATE_LIMIT_CONFIG = {
   16	  maxFailedAttempts: 5,
   17	  lockoutWindowMinutes: 15,
   18	  lockoutDurationMinutes: 15,
   19	  cleanupProbability: 0.1,
   20	} as const;
   21	
   22	// Helper function to safely convert union type to Date
   23	function safeToDate(
   24	  value: string | number | bigint | Date | null | undefined
   25	): Date | null {
   26	  if (value === null || value === undefined) {
   27	    return null;
   28	  }
   29	
   30	  // kysely types max() over a timestamp column as possibly a Date.
   31	  if (value instanceof Date) {
   32	    return value;
   33	  }
   34	
   35	  if (typeof value === "bigint") {
   36	    // Convert bigint to number (assuming it's a timestamp in milliseconds)
   37	    return new Date(Number(value));
   38	  }
   39	
   40	  return new Date(value);
   41	}
   42	
   43	export async function handle(request: Request) {
   44	  try {
   45	    const json = superjson.parse(await request.text());
   46	    const { identifier, password } = schema.parse(json);
   47	
   48	    // Canonicalize phone numbers to Nigeria's international format so
   49	    // local and +234 spellings share the same login throttle key.
   50	    const isEmail = identifier.includes("@");
   51	    const phoneDigits = identifier.replace(/\D/g, "");
   52	    const canonicalPhone = phoneDigits.startsWith("0")
   53	      ? "234" + phoneDigits.slice(1)
   54	      : phoneDigits.length === 10 ? "234" + phoneDigits : phoneDigits;
   55	    const normalizedIdentifier = isEmail ? identifier.trim().toLowerCase() : "phone:" + canonicalPhone;
   56	    const phoneVariants = new Set<string>();
   57	    if (!isEmail) {
   58	      phoneVariants.add(canonicalPhone);
   59	      if (canonicalPhone.startsWith("234")) phoneVariants.add("0" + canonicalPhone.slice(3));
   60	    }
   61	    const now = new Date();
   62	    const windowStart = new Date(
   63	      now.getTime() - RATE_LIMIT_CONFIG.lockoutWindowMinutes * 60 * 1000
   64	    );
   65	
   66	    // Start transaction for atomic rate limiting and session creation
   67	    const result = await db.transaction().execute(async (trx) => {
   68	      // Use PostgreSQL advisory lock to serialize access per email
   69	      // This prevents concurrent processing of the same email address
   70	      // The lock is automatically released when the transaction ends
   71	      await sql`SELECT pg_advisory_xact_lock(hashtextextended(${normalizedIdentifier},0))`.execute(
   72	        trx
   73	      );
   74	
   75	      // Get rate limiting info efficiently - use COUNT and MAX instead of SELECT *
   76	      const rateLimitQuery = await trx
   77	        .selectFrom("loginAttempts")
   78	        .select([
   79	          trx.fn.countAll<number>().as("failedCount"),
   80	          trx.fn.max(trx.dynamic.ref("attemptedAt")).as("lastFailedAt"),
   81	        ])
   82	        .where("email", "=", normalizedIdentifier)
   83	        .where("success", "=", false)
   84	        .where("attemptedAt", ">=", windowStart)
   85	        .where("attemptedAt", "is not", null) // Ensure null safety
   86	        .executeTakeFirst();
   87	
   88	      const { failedCount = 0, lastFailedAt = null } = rateLimitQuery || {};
   89	      const safeLastFailedAt = safeToDate(lastFailedAt);
   90	
   91	      // Check if user is locked out
   92	      if (
   93	        rateLimitQuery &&
   94	        failedCount >= RATE_LIMIT_CONFIG.maxFailedAttempts &&
   95	        safeLastFailedAt
   96	      ) {
   97	        const lockoutEnd = new Date(
   98	          safeLastFailedAt.getTime() +
   99	            RATE_LIMIT_CONFIG.lockoutDurationMinutes * 60 * 1000
  100	        );
  101	
  102	        if (now < lockoutEnd) {
  103	          const remainingMinutes = Math.ceil(
  104	            (lockoutEnd.getTime() - now.getTime()) / (60 * 1000)
  105	          );
  106	          // DO NOT log blocked attempts to prevent extending lockout indefinitely
  107	          return {
  108	            type: "rate_limited" as const,
  109	            remainingMinutes,
  110	          };
  111	        }
  112	      }
  113	
  114	      // Find the account by normalized email or phone number.
  115	      const userQuery = trx
  116	        .selectFrom("users")
  117	        .innerJoin("userPasswords", "users.id", "userPasswords.userId")
  118	        .select([
  119	          "users.id",
  120	          "users.email",
  121	          "users.displayName",
  122	          "users.avatarUrl",
  123	          "users.role",
  124	          "users.mustChangePassword",
  125	          "userPasswords.passwordHash",
  126	        ]);
  127	      const userResults = await (isEmail
  128	        ? userQuery.where(sql`LOWER(users.email)`, "=", normalizedIdentifier)
  129	        : userQuery.where(sql<boolean>`regexp_replace(COALESCE(users.phone, ''), '[^0-9]', '', 'g') IN (${sql.join([...phoneVariants].map(value => sql`${value}`))})`))
  130	        .orderBy("users.id").limit(1).execute();
  131	
  132	      if (userResults.length === 0) {
  133	        // Log failed attempt for non-existent user
  134	        await trx
  135	          .insertInto("loginAttempts")
  136	          .values({
  137	            email: normalizedIdentifier,
  138	            attemptedAt: now,
  139	            success: false,
  140	          })
  141	          .execute();
  142	
  143	        return {
  144	          type: "auth_failed" as const,
  145	        };
  146	      }
  147	
  148	      const user = userResults[0];
  149	
  150	      // Verify password
  151	      const passwordValid = await compare(password, user.passwordHash);
  152	      if (!passwordValid) {
  153	        // Log failed attempt for invalid password
  154	        await trx
  155	          .insertInto("loginAttempts")
  156	          .values({
  157	            email: normalizedIdentifier,
  158	            attemptedAt: now,
  159	            success: false,
  160	          })
  161	          .execute();
  162	
  163	        return {
  164	          type: "auth_failed" as const,
  165	        };
  166	      }
  167	
  168	      // Password is valid - log successful attempt
  169	      await trx
  170	        .insertInto("loginAttempts")
  171	        .values({
  172	          email: normalizedIdentifier,
  173	          attemptedAt: now,
  174	          success: true,
  175	        })
  176	        .execute();
  177	
  178	      // Create session inside the same transaction to ensure atomicity
  179	      const sessionId = randomBytes(32).toString("hex");
  180	      const expiresAt = new Date(
  181	        now.getTime() + SessionExpirationSeconds * 1000
  182	      );
  183	
  184	      await trx
  185	        .insertInto("sessions")
  186	        .values({
  187	          id: sessionId,
  188	          userId: user.id,
  189	          createdAt: now,
  190	          lastAccessed: now,
  191	          expiresAt: expiresAt,
  192	        })
  193	        .execute();
  194	
  195	      // Reset failed attempts counter by deleting previous failed attempts
  196	      // This preserves audit trail of successful logins
  197	      await trx
  198	        .deleteFrom("loginAttempts")
  199	        .where("email", "=", normalizedIdentifier)
  200	        .where("success", "=", false)
  201	        .execute();
  202	
  203	      return {
  204	        type: "success" as const,
  205	        user,
  206	        sessionId,
  207	        sessionCreatedAt: now,
  208	      };
  209	    });
  210	
  211	    // Clean up old login attempts periodically
  212	    // Run cleanup outside transaction to prevent extending transaction time and potential deadlocks
  213	    if (Math.random() < RATE_LIMIT_CONFIG.cleanupProbability) {
  214	      const cleanupBefore = new Date(
  215	        now.getTime() - RATE_LIMIT_CONFIG.lockoutWindowMinutes * 60 * 1000
  216	      );
  217	      try {
  218	        const deleteResult = await db
  219	          .deleteFrom("loginAttempts")
  220	          .where("attemptedAt", "<", cleanupBefore)
  221	          .where("attemptedAt", "is not", null)
  222	          .executeTakeFirst();
  223	      } catch {
  224	        // Don't fail the login if cleanup fails
  225	      }
  226	    }
  227	
  228	    // Handle different transaction results
  229	    if (result.type === "rate_limited") {
  230	      return new Response(
  231	        superjson.stringify({
  232	          message: `Too many failed login attempts. Account locked for ${result.remainingMinutes} more minutes.`,
  233	        }),
  234	        {
  235	          status: 429,
  236	          headers: {
  237	            "Content-Type": "application/json",
  238	          },
  239	        }
  240	      );
  241	    }
  242	
  243	    if (result.type === "auth_failed") {
  244	      return new Response(
  245	        superjson.stringify({ message: "Invalid email, phone number or password" }),
  246	        {
  247	          status: 401,
  248	          headers: {
  249	            "Content-Type": "application/json",
  250	          },
  251	        }
  252	      );
  253	    }
  254	
  255	    // Success case - session was already created in transaction
  256	    const user = result.user;
  257	
  258	    // Create response with user data (excluding sensitive information)
  259	    const userData: User = {
  260	      id: user.id,
  261	      email: user.email,
  262	      avatarUrl: user.avatarUrl,
  263	      displayName: user.displayName,
  264	      role: user.role,
  265	      mustChangePassword: Boolean(user.mustChangePassword),
  266	    };
  267	
  268	    const response = new Response(
  269	      superjson.stringify({
  270	        user: userData,
  271	      }),
  272	      {
  273	        headers: {
  274	          "Content-Type": "application/json",
  275	        },
  276	      }
  277	    );
  278	
  279	    // Set session cookie
  280	    await setServerSession(response, {
  281	      id: result.sessionId,
  282	      createdAt: result.sessionCreatedAt.getTime(),
  283	      lastAccessed: result.sessionCreatedAt.getTime(),
  284	    });
  285	
  286	    return response;
  287	  } catch (error) {
  288	    return new Response(
  289	      superjson.stringify({ message: "Authentication failed" }),
  290	      {
  291	        status: 400,
  292	        headers: {
  293	          "Content-Type": "application/json",
  294	        },
  295	      }
  296	    );
  297	  }
  298	}
  299	

