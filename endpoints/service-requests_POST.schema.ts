import { z } from "zod";
import superjson from "superjson";
export const schema = z.object({
  title: z.string().trim().min(4).max(180),
  description: z.string().trim().max(4000).optional(),
  categoryName: z.string().trim().min(2).max(100),
  serviceLocation: z.string().trim().min(3).max(500),
  priority: z.enum(["low", "normal", "high", "critical"]).default("normal"),
  customerId: z.string().regex(/^\d+$/).optional(),
   10	  assignedEngineerId: z.string().regex(/^\d+$/).optional(),
   11	});
   12	export type InputType = z.infer<typeof schema>;
   13	export type OutputType = { id: string; reference: string; status: string };
   14	export const postServiceRequest = async (body: InputType, init?: RequestInit): Promise<OutputType> => {
   15	  const parsed = schema.parse(body);
   16	  const response = await fetch("/_api/service-requests", { method: "POST", body: superjson.stringify(parsed), ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
   17	  if (!response.ok) { const data = superjson.parse<{ error: string }>(await response.text()); throw new Error(data.error || "Unable to create request"); }
   18	  return superjson.parse<OutputType>(await response.text());
   19	};

