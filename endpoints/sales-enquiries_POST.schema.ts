import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({
  contactName: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(7).max(40).regex(/^[+0-9\s().-]+$/),
  email: z.string().trim().email().max(200),
  organization: z.string().trim().max(160).optional(),
  interestType: z.enum(["product", "service", "project", "general"]),
  interestLabel: z.string().trim().min(2).max(180),
  productId: z.string().regex(/^\d+$/).optional(),
  categoryId: z.string().regex(/^\d+$/).optional(),
  serviceId: z.string().regex(/^\d+$/).optional(),
  requirements: z.string().trim().min(15).max(3000),
  preferredContactMethod: z.enum(["phone", "email", "whatsapp"]),
  website: z.string().max(300).optional(),
}).superRefine((input, context) => {
  if (input.interestType === "product" && !input.productId && !input.categoryId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["interestLabel"],
      message: "Choose a product or product category.",
    });
  }
  if (input.interestType === "service" && !input.serviceId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["interestLabel"],
      message: "Choose a service.",
    });
  }
  if (input.interestType === "product" && input.serviceId) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["serviceId"],
      message: "A product enquiry cannot reference a service.",
    });
  }
  if (input.interestType === "service" && (input.productId || input.categoryId)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["interestType"],
      message: "A service enquiry cannot reference a product.",
    });
  }
  if ((input.interestType === "project" || input.interestType === "general") &&
      (input.productId || input.categoryId || input.serviceId)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["interestType"],
      message: "Select product or service interest to attach a catalogue item.",
    });
  }
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { id: string; reference: string; ok: true };

export async function postSalesEnquiry(input: InputType): Promise<OutputType> {
  const parsed = schema.parse(input);
  const response = await fetch("/_api/sales-enquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: superjson.stringify(parsed),
  });
  const data = superjson.parse<OutputType & { error?: string }>(
    await response.text(),
  );
  if (!response.ok) throw new Error(data.error || "Unable to submit enquiry.");
  return data;
}
