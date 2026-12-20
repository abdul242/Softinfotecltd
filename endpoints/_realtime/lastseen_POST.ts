import { lastSeen } from "@floot/realtime";
import { schema } from "./lastseen_POST.schema";
import superjson from "superjson";

// The browser POSTs { channel, userIds } and gets back { lastSeen: { userId: ts } }
// for the offline users it's rendering. Fetch on demand for a bounded set and cache
// it (last-seen changes slowly). An absent userId means online now, or last seen
// beyond the retention window.
//
   10	// Security: last-seen reveals who was active when, so only return it to a user who
   11	// may see this channel's roster. Ships disabled — add your check, then set
   12	// AUTH_IMPLEMENTED to true.
   13	const AUTH_IMPLEMENTED = false;
   14	
   15	const json = (data: unknown, status = 200) =>
   16	  new Response(superjson.stringify(data), {
   17	    status,
   18	    headers: { "Content-Type": "application/json" },
   19	  });
   20	
   21	export async function handle(request: Request) {
   22	  const { channel, userIds } = schema.parse(superjson.parse(await request.text()));
   23	
   24	  // const session = await getServerSession(request);
   25	  // if (!session || !userMaySeeChannel(session, channel)) return json({ error: "Unauthorized" }, 401);
   26	  if (!AUTH_IMPLEMENTED) {
   27	    return json(
   28	      { error: "realtime last-seen is disabled until you add an auth check in _realtime/lastseen (see the comment)" },
   29	      501,
   30	    );
   31	  }
   32	
   33	  const result = await lastSeen(channel, userIds);
   34	  if (!result.ok) {
   35	    return json({ error: result.error.message }, 500);
   36	  }
   37	  return json({ lastSeen: result.lastSeen });
   38	}
   39	

