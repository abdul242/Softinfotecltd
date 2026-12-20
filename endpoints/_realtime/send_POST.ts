import { publish } from "@floot/realtime";
import { schema } from "./send_POST.schema";
import superjson from "superjson";

// The browser POSTs here and you publish server-side after authorizing the user.
//
// Security: this can publish to any of your app's channels, so authenticate the
// user and check they may publish to the channel before enabling. Ships disabled —
// add your check, then set AUTH_IMPLEMENTED to true.
   10	const AUTH_IMPLEMENTED = false;
   11	
   12	const json = (data: unknown, status = 200) =>
   13	  new Response(superjson.stringify(data), {
   14	    status,
   15	    headers: { "Content-Type": "application/json" },
   16	  });
   17	
   18	export async function handle(request: Request) {
   19	  const input = schema.parse(superjson.parse(await request.text()));
   20	  // The client batches: a request carries one message or several (in order).
   21	  const messages = "messages" in input ? input.messages : [input];
   22	
   23	  // Check EVERY message's channel, not just the first:
   24	  // const session = await getServerSession(request);
   25	  // if (!session || !messages.every((m) => userMayPublishTo(session, m.channel))) {
   26	  //   return json({ error: "Unauthorized" }, 401);
   27	  // }
   28	  if (!AUTH_IMPLEMENTED) {
   29	    return json(
   30	      { error: "realtime send is disabled until you add an auth check in _realtime/send (see the comment)" },
   31	      501,
   32	    );
   33	  }
   34	
   35	  // Publish in order within each channel (subscribers see them in send order);
   36	  // different channels go out in parallel.
   37	  const byChannel = new Map<string, unknown[]>();
   38	  for (const m of messages) {
   39	    const list = byChannel.get(m.channel) ?? [];
   40	    list.push(m.data);
   41	    byChannel.set(m.channel, list);
   42	  }
   43	  let delivered = 0;
   44	  const failures: string[] = [];
   45	  await Promise.all(
   46	    Array.from(byChannel, async ([channel, datas]) => {
   47	      for (const data of datas) {
   48	        const result = await publish(channel, data);
   49	        if (result.ok) delivered += result.delivered;
   50	        else failures.push(result.error.message);
   51	      }
   52	    }),
   53	  );
   54	  if (failures.length > 0) {
   55	    return json({ error: failures[0] }, 500);
   56	  }
   57	  return json({ ok: true, delivered });
   58	}
   59