import { z } from "zod";
import superjson from "superjson";

const message = z.object({
  channel: z.string(),
  data: z.unknown(),
});

// One message, or a batch: RealtimeClient.send() puts everything sent within
   10	// 50 ms (or while a send request is in flight) into one request.
   11	export const MAX_SEND_BATCH = 50;
   12	export const schema = z.union([
   13	  message,
   14	  z.object({ messages: z.array(message).min(1).max(MAX_SEND_BATCH) }),
   15	]);
   16	
   17	export type InputType = z.infer<typeof schema>;
   18	
   19	export type OutputType = { ok: true; delivered: number } | { error: string };
   20	
   21	export const postRealtimeSend = async (
   22	  body: InputType,
   23	  init?: RequestInit,
   24	): Promise<OutputType> => {
   25	  const validatedInput = schema.parse(body);
   26	  const result = await fetch(`/_api/_realtime/send`, {
   27	    method: "POST",
   28	    body: superjson.stringify(validatedInput),
   29	    ...init,
   30	    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
   31	  });
   32	  return superjson.parse<OutputType>(await result.text());
   33	};
   34	

