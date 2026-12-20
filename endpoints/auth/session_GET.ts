import {
  setServerSession,
  NotAuthenticatedError,
} from "../../helpers/getSetServerSession";
import { User } from "../../helpers/User";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import superjson from "superjson";

export async function handle(request: Request) {
   10	  try {
   11	    const { user, session } = await getServerUserSession(request);
   12	
   13	    // Create response with user data
   14	    const response = new Response(
   15	      superjson.stringify({
   16	        user: {
   17	          id: user.id,
   18	          email: user.email,
   19	          displayName: user.displayName,
   20	          avatarUrl: user.avatarUrl,
   21	          role: user.role,
   22	        } satisfies User,
   23	      }),
   24	      {
   25	        headers: {
   26	          "Content-Type": "application/json",
   27	        },
   28	      }
   29	    );
   30	
   31	    // Update the session cookie with the new lastAccessed time
   32	    await setServerSession(response, {
   33	      id: session.id,
   34	      createdAt: session.createdAt,
   35	      lastAccessed: session.lastAccessed.getTime(),
   36	    });
   37	
   38	    return response;
   39	  } catch (error) {
   40	    if (error instanceof NotAuthenticatedError) {
   41	      return new Response(
   42	        superjson.stringify({ error: "Not authenticated" }),
   43	        {
   44	          status: 401,
   45	          headers: {
   46	            "Content-Type": "application/json",
   47	          },
   48	        }
   49	      );
   50	    }
   51	    console.error("Session validation error:", error);
   52	    return new Response(
   53	      superjson.stringify({ error: "Session validation failed" }),
   54	      {
   55	        status: 400,
   56	        headers: {
   57	          "Content-Type": "application/json",
   58	        },
   59	      }
   60	    );
   61	  }
   62	}
   63	

