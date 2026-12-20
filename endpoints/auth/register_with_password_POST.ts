// adapt this to the database schema and helpers if necessary
import { db } from "../../helpers/db";
import { sql } from "kysely";
import { schema } from "./register_with_password_POST.schema";
import { randomBytes } from "crypto";
import {
  setServerSession,
  SessionExpirationSeconds,
} from "../../helpers/getSetServerSession";
   10	import { generatePasswordHash } from "../../helpers/generatePasswordHash";
   11	import superjson from "superjson";
   12	
   13	export async function handle(request: Request) {
   14	  return new Response(
   15	    superjson.stringify({ message: "Self-registration is disabled. Please contact Soft Information Technology Ltd to request an account." }),
   16	    { status: 403, headers: { "Content-Type": "application/json" } }
   17	  );
   18	  /*
   19	  try {
   20	    const json = superjson.parse(await request.text());
   21	    const { email: rawEmail, password, displayName } = schema.parse(json);
   22	    // One account per address: emails are stored and compared in lowercase.
   23	    const email = rawEmail.trim().toLowerCase();
   24	
   25	    // Check if email already exists
   26	    const existingUser = await db
   27	      .selectFrom("users")
   28	      .select("id")
   29	      .where(sql`LOWER(email)`, "=", email)
   30	      .limit(1)
   31	      .execute();
   32	
   33	    if (existingUser.length > 0) {
   34	      return new Response(
   35	        superjson.stringify({ message: "email already in use" }),
   36	        {
   37	          status: 409,
   38	          headers: {
   39	            "Content-Type": "application/json",
   40	          },
   41	        }
   42	      );
   43	    }
   44	
   45	    const passwordHash = await generatePasswordHash(password);
   46	
   47	    // Create new user
   48	    const newUser = await db.transaction().execute(async (trx) => {
   49	      // Insert the user
   50	      const [user] = await trx
   51	        .insertInto("users")
   52	        .values({
   53	          email,
   54	          displayName,
   55	          role: "user", // Default role
   56	        })
   57	        .returning(["id", "email", "displayName", "createdAt"])
   58	        .execute();
   59	
   60	      // Store the password hash in another table
   61	      await trx
   62	        .insertInto("userPasswords")
   63	        .values({
   64	          userId: user.id,
   65	          passwordHash,
   66	        })
   67	        .execute();
   68	
   69	      return user;
   70	    });
   71	
   72	    // Create a new session
   73	    const sessionId = randomBytes(32).toString("hex");
   74	    const now = new Date();
   75	    const expiresAt = new Date(now.getTime() + SessionExpirationSeconds * 1000);
   76	
   77	    await db
   78	      .insertInto("sessions")
   79	      .values({
   80	        id: sessionId,
   81	        userId: newUser.id,
   82	        createdAt: now,
   83	        lastAccessed: now,
   84	        expiresAt,
   85	      })
   86	      .execute();
   87	
   88	    // Create response with user data
   89	    const response = new Response(
   90	      superjson.stringify({
   91	        user: {
   92	          ...newUser,
   93	          role: "user" as const,
   94	        },
   95	      }),
   96	      {
   97	        headers: {
   98	          "Content-Type": "application/json",
   99	        },
  100	      }
  101	    );
  102	
  103	    // Set session cookie
  104	    await setServerSession(response, {
  105	      id: sessionId,
  106	      createdAt: now.getTime(),
  107	      lastAccessed: now.getTime(),
  108	    });
  109	
  110	    return response;
  111	  } catch (error: unknown) {
  112	    // Two sign-ups for the same address at the same moment: the unique index
  113	    // on lower(email) refuses the second one.
  114	    if ((error as { code?: string } | null)?.code === "23505") {
  115	      return new Response(
  116	        superjson.stringify({ message: "email already in use" }),
  117	        {
  118	          status: 409,
  119	          headers: {
  120	            "Content-Type": "application/json",
  121	          },
  122	        }
  123	      );
  124	    }
  125	    console.error("Registration error:", error);
  126	    const errorMessage =
  127	      error instanceof Error ? error.message : "Registration failed";
  128	    return new Response(
  129	      superjson.stringify({ message: errorMessage }),
  130	      {
  131	        status: 400,
  132	        headers: {
  133	          "Content-Type": "application/json",
  134	        },
  135	      }
  136	    );
  137	  }
  138	  */
  139	}
  140	

