import { z } from "zod";
import { User } from "../../helpers/User";
import superjson from "superjson";

export const schema = z.object({
  identifier: z.string().trim().min(3, "Email or phone number is required").max(200, "Enter a valid email or phone number").refine(value => value.includes("@") ? z.string().email().safeParse(value).success : value.replace(/\D/g, "").length >= 7 && value.replace(/\D/g, "").length <= 20, "Enter a valid email address or phone number"),
  password: z.string().min(1, "Password is required"),
});

export type OutputType = {
  user: User;
};

export const postLogin = async (
  body: z.infer<typeof schema>,
  init?: RequestInit
): Promise<OutputType> => {
  const validatedInput = schema.parse(body);
  const result = await fetch(`/_api/auth/login_with_password`, {
    method: "POST",
    body: superjson.stringify(validatedInput),
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    credentials: "include", // Important for cookies to be sent and received
  });

  if (!result.ok) {
    const errorData = superjson.parse<{ message: string }>(await result.text());
    throw new Error(errorData.message || "Login failed");
  }

  return superjson.parse<OutputType>(await result.text());
};
