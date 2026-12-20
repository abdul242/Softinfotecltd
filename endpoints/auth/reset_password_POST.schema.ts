import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({
  email: z.string().email("Enter a valid email"),
  code: z.string().trim().min(1, "Enter the code from the email"),
  newPassword: z.string().min(8, "Use at least 8 characters"),
});

   10	export type OutputType = { ok: true };
   11	
   12	export const postResetPassword = async (
   13	  body: z.infer<typeof schema>,
   14	  init?: RequestInit
   15	): Promise<OutputType> => {
   16	  const validatedInput = schema.parse(body);
   17	  const result = await fetch(`/_api/auth/reset_password`, {
   18	    method: "POST",
   19	    body: superjson.stringify(validatedInput),
   20	    ...init,
   21	    headers: {
   22	      "Content-Type": "application/json",
   23	      ...(init?.headers ?? {}),
   24	    },
   25	    credentials: "include",
   26	  });
   27	
   28	  if (!result.ok) {
   29	    const errorData = superjson.parse<{ message: string }>(await result.text());
   30	    throw new Error(errorData.message || "Could not reset the password");
   31	  }
   32	
   33	  return superjson.parse<OutputType>(await result.text());
   34	};
   35	

