import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({
  email: z.string().email("Enter a valid email"),
});

export type OutputType = { ok: true };

   10	export const postRequestPasswordReset = async (
   11	  body: z.infer<typeof schema>,
   12	  init?: RequestInit
   13	): Promise<OutputType> => {
   14	  const validatedInput = schema.parse(body);
   15	  const result = await fetch(`/_api/auth/request_password_reset`, {
   16	    method: "POST",
   17	    body: superjson.stringify(validatedInput),
   18	    ...init,
   19	    headers: {
   20	      "Content-Type": "application/json",
   21	      ...(init?.headers ?? {}),
   22	    },
   23	    credentials: "include",
   24	  });
   25	
   26	  if (!result.ok) {
   27	    const errorData = superjson.parse<{ message: string }>(await result.text());
   28	    throw new Error(errorData.message || "Could not send a reset code");
   29	  }
   30	
   31	  return superjson.parse<OutputType>(await result.text());
   32	};
   33	

