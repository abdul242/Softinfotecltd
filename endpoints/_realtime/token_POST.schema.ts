import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({});

export type InputType = z.infer<typeof schema>;

// status is set on a failed request: RealtimeClient retries a 401/403 (signed
// out) slowly instead of in a loop, so keep returning one of those for that case.
   10	export type OutputType =
   11	  | { token: string; wssEndpoint: string; userId: string }
   12	  | { error: string; status?: number };
   13	
   14	export const postRealtimeToken = async (
   15	  body: InputType = {},
   16	  init?: RequestInit,
   17	): Promise<OutputType> => {
   18	  const validatedInput = schema.parse(body);
   19	  const result = await fetch(`/_api/_realtime/token`, {
   20	    method: "POST",
   21	    body: superjson.stringify(validatedInput),
   22	    ...init,
   23	    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
   24	  });
   25	  const text = await result.text();
   26	  if (!result.ok) {
   27	    let message = "HTTP " + result.status;
   28	    try {
   29	      const parsed = superjson.parse<{ error?: unknown }>(text);
   30	      if (parsed && typeof parsed.error === "string") message = parsed.error;
   31	    } catch {}
   32	    return { error: message, status: result.status };
   33	  }
   34	  return superjson.parse<OutputType>(text);
   35	};
   36	

