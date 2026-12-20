import { createToken } from "@floot/realtime";
import superjson from "superjson";

// Mints a realtime token for the current connection. Who the user is and which
// channels they may access are both yours to set.
//
// Identity (userId — what presence reports as online). Pick a source:
//  - logged-in: read your session, e.g.
//      const userId = (await getServerSession(request))?.user.id;
   10	//  - anonymous: an id you generate (crypto.randomUUID()). To keep it stable across
   11	//      reconnects, persist it — e.g. set + read a cookie here, or have the client
   12	//      store it and send it (see the next option).
   13	//  - from the client: add fields to the schema (token_POST.schema), read them off
   14	//      the request body here, and pass them where RealtimeClient calls
   15	//      postRealtimeToken().
   16	const json = (data: unknown, status = 200) =>
   17	  new Response(superjson.stringify(data), {
   18	    status,
   19	    headers: { "Content-Type": "application/json" },
   20	  });
   21	
   22	export async function handle(request: Request) {
   23	  const userId = "anonymous"; // <- replace with a real per-user id (see above)
   24	
   25	  // Grant only the channels this user may access, matching your channels.* builders.
   26	  // Shared rooms: ["room:*", "__presence:*"] is enough — the room code is the join secret.
   27	  // Private/role-scoped apps (logins, per-user data): grant specific ids from the
   28	  // session/role — e.g. an operator gets the team/presence channels, a customer gets
   29	  // only its own thread. Don't grant a blanket "topic:*" or an internal presence
   30	  // channel to everyone; that's how every user ends up subscribed to every thread.
   31	  const channels: string[] = [];
   32	  if (channels.length === 0) {
   33	    return json({ error: "Realtime: set channel grants in _realtime/token" }, 500);
   34	  }
   35	
   36	  const result = await createToken({ userId, channels, ttlSeconds: 3600 });
   37	  if (!result.ok) {
   38	    return json({ error: result.error.message }, 500);
   39	  }
   40	  return json({ token: result.token, wssEndpoint: result.wssEndpoint, userId });
   41	}
   42	

