import { z } from "zod";
import superjson from "superjson";
export const schema = z.object({
  title: z.string().trim().min(4).max(180),
  description: z.string().trim().max(4000).optional(),
  categoryName: z.string().trim().min(2).max(100),
  serviceLocation: z.string().trim().min(3).max(500),
  priority: z.enum(["low", "normal", "high", "critical"]).default("normal"),
  customerId: z.string().regex(/^\d+$/).optional(),
  assignedEngineerId: z.string().regex(/^\d+$/).optional(),
});
export type InputType = z.infer<typeof schema>;
export type OutputType = { id: string; reference: string; status: string };
export const postServiceRequest = async (body: InputType, init?: RequestInit): Promise<OutputType> => {
  const parsed = schema.parse(body);
  const response = await fetch("/_api/service-requests", { method: "POST", body: superjson.stringify(parsed), ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  if (!response.ok) { const data = superjson.parse<{ error: string }>(await response.text()); throw new Error(data.error || "Unable to create request"); }
  return superjson.parse<OutputType>(await response.text());
};

