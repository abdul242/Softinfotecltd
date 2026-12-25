import { randomBytes } from "crypto";
import superjson from "superjson";
import { ZodError } from "zod";
import { schema } from "./sales-enquiries_POST.schema";
import { db } from "../helpers/db";
import { sendBusinessNotification } from "../helpers/sendBusinessNotification";

export async function handle(request: Request) {
  try {
    const input = schema.parse(superjson.parse(await request.text()));
    if (input.website) {
      return new Response(superjson.stringify({ error: "Unable to submit enquiry." }), { status: 400 });
    }

    let productId: string | null = null;
    let categoryId: string | null = null;
    let serviceId: string | null = null;
    let interestLabel = input.interestLabel;

    if (input.productId) {
      const product = await db
        .selectFrom("products as p")
        .innerJoin("productCategories as c", "c.id", "p.categoryId")
        .select(["p.id", "p.name", "p.categoryId", "c.active as categoryActive"])
        .where("p.id", "=", input.productId)
        .where("p.active", "=", true)
        .where("p.published", "=", true)
        .executeTakeFirst();
      if (!product || !product.categoryActive) {
        return new Response(superjson.stringify({ error: "The selected product is no longer available." }), { status: 400 });
      }
      if (input.categoryId && input.categoryId !== String(product.categoryId)) {
        return new Response(superjson.stringify({ error: "The product does not belong to the selected category." }), { status: 400 });
      }
      productId = String(product.id);
      categoryId = String(product.categoryId);
      interestLabel = product.name;
    } else if (input.categoryId) {
      const category = await db
        .selectFrom("productCategories")
        .select(["id", "name"])
        .where("id", "=", input.categoryId)
        .where("active", "=", true)
        .executeTakeFirst();
      if (!category) {
        return new Response(superjson.stringify({ error: "The selected category is no longer available." }), { status: 400 });
      }
      categoryId = String(category.id);
      interestLabel = category.name;
    }

    if (input.serviceId) {
      const service = await db
        .selectFrom("solutionServices")
        .select(["id", "name"])
        .where("id", "=", input.serviceId)
        .where("active", "=", true)
        .executeTakeFirst();
      if (!service) {
        return new Response(superjson.stringify({ error: "The selected service is no longer available." }), { status: 400 });
      }
      serviceId = String(service.id);
      interestLabel = service.name;
    }

    const reference = `SIT-ENQ-${new Date().getFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
    const enquiry = await db
      .insertInto("salesEnquiries")
      .values({
        reference,
        contactName: input.contactName,
        phone: input.phone,
        email: input.email.toLowerCase(),
        organization: input.organization || null,
        interestType: input.interestType,
        interestLabel,
        productId,
        categoryId,
        serviceId,
        requirements: input.requirements,
        preferredContactMethod: input.preferredContactMethod,
        status: "new",
      })
      .returning(["id", "reference"])
      .executeTakeFirstOrThrow();

    const salesUsers = await db
      .selectFrom("users")
      .select("id")
      .where("role", "in", ["admin", "super_admin", "sales"])
      .execute();
    const notifications = await Promise.allSettled(salesUsers.map(({ id }) =>
      sendBusinessNotification({
        userId: id,
        subject: "New website sales enquiry",
        message: `A new ${input.interestType} enquiry (${reference}) is ready for follow-up.`,
      }),
    ));
    notifications.forEach((result) => {
      if (result.status === "rejected") {
        console.error("Sales enquiry notification failed", result.reason instanceof Error ? result.reason.name : "Unknown error");
      }
    });

    return new Response(superjson.stringify({
      ok: true,
      id: String(enquiry.id),
      reference: enquiry.reference,
    }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return new Response(superjson.stringify({ error: "Please check the enquiry details and try again." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    console.error("Sales enquiry submission failed", error instanceof Error ? error.name : "Unknown error");
    return new Response(superjson.stringify({ error: "Unable to submit your enquiry right now." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
