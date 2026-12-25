import superjson from "superjson";
import { ZodError, z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";
import { isSafeExternalUrl } from "../helpers/isSafeExternalUrl";

const imageUrl = z.string().trim().max(2000).nullable().optional().refine(
  (value) => value == null || value === "" || isSafeExternalUrl(value) ||
    (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")),
  "Enter a valid image URL.",
);
const sortOrder = z.number().int().min(0).max(100000).default(0);
const categoryFields = {
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  imageUrl,
  sortOrder,
};
const productFields = {
  categoryId: z.string().regex(/^\d+$/),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().min(5).max(3000),
  specifications: z.record(z.string().trim().min(1).max(80), z.string().trim().max(500)).default({}),
  imageUrl,
  imageAlt: z.string().trim().max(300).nullable().optional(),
  price: z.number().finite().min(0).max(999999999999.99).nullable().optional(),
  currency: z.string().trim().regex(/^[A-Z]{3}$/).default("NGN"),
  availability: z.enum(["in_stock", "out_of_stock", "pre_order", "quote_only"]).default("quote_only"),
  stockQuantity: z.number().int().min(0).nullable().optional(),
  sortOrder,
  published: z.boolean().default(false),
};
const serviceFields = {
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().min(5).max(2000),
  iconKey: z.enum(["battery", "camera", "laptop", "network", "consultancy", "wrench"]).default("wrench"),
  sortOrder,
};

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("category.create"), ...categoryFields }),
  z.object({ action: z.literal("category.update"), id: z.string().regex(/^\d+$/), ...categoryFields }),
  z.object({ action: z.literal("category.archive"), id: z.string().regex(/^\d+$/) }),
  z.object({ action: z.literal("product.create"), ...productFields }),
  z.object({ action: z.literal("product.update"), id: z.string().regex(/^\d+$/), ...productFields }),
  z.object({ action: z.literal("product.archive"), id: z.string().regex(/^\d+$/) }),
  z.object({ action: z.literal("service.create"), ...serviceFields }),
  z.object({ action: z.literal("service.update"), id: z.string().regex(/^\d+$/), ...serviceFields }),
  z.object({ action: z.literal("service.archive"), id: z.string().regex(/^\d+$/) }),
]);

class CatalogueRecordNotFoundError extends Error {}

function slugify(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 140);
}

function imageValue(value: string | null | undefined) {
  return value || null;
}

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null &&
    "code" in error && error.code === code;
}

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin" && user.role !== "super_admin") {
      return new Response(superjson.stringify({ error: "Administrator access required." }), { status: 403 });
    }

    const input = schema.parse(superjson.parse(await request.text()));
    const now = new Date();

    if (input.action.startsWith("category.")) {
      if (input.action === "category.archive") {
        const result = await db.transaction().execute(async (trx) => {
          const row = await trx.updateTable("productCategories")
            .set({ active: false, updatedAt: now })
            .where("id", "=", input.id)
            .returning("id")
            .executeTakeFirst();
          if (!row) return false;
          await trx.insertInto("auditLogs").values({
            actorId: user.id, action: "catalog.category.archived",
            entityType: "product_category", entityId: row.id, details: {},
          }).execute();
          return true;
        });
        if (!result) return new Response(superjson.stringify({ error: "Category not found." }), { status: 404 });
      } else {
        if (input.action !== "category.create" && input.action !== "category.update") {
          throw new Error("Unsupported category action.");
        }
        const name = input.name;
        const slug = slugify(name);
        if (!slug) return new Response(superjson.stringify({ error: "Enter a category name containing letters or numbers." }), { status: 400 });
        await db.transaction().execute(async (trx) => {
          const values = {
            name, slug, description: input.description || null,
            imageUrl: imageValue(input.imageUrl), sortOrder: input.sortOrder, active: true, updatedAt: now,
          };
          const row = input.action === "category.create"
            ? await trx.insertInto("productCategories").values(values).returning("id").executeTakeFirstOrThrow()
            : await trx.updateTable("productCategories").set(values).where("id", "=", input.id).returning("id").executeTakeFirst();
          if (!row) throw new CatalogueRecordNotFoundError("Category not found.");
          await trx.insertInto("auditLogs").values({
            actorId: user.id, action: `catalog.category.${input.action.endsWith("create") ? "created" : "updated"}`,
            entityType: "product_category", entityId: row.id, details: { name },
          }).execute();
        });
      }
    } else if (input.action.startsWith("product.")) {
      if (input.action === "product.archive") {
        const result = await db.transaction().execute(async (trx) => {
          const row = await trx.updateTable("products")
            .set({ active: false, published: false, updatedAt: now })
            .where("id", "=", input.id)
            .returning("id")
            .executeTakeFirst();
          if (!row) return false;
          await trx.insertInto("auditLogs").values({
            actorId: user.id, action: "catalog.product.archived",
            entityType: "product", entityId: row.id, details: {},
          }).execute();
          return true;
        });
        if (!result) return new Response(superjson.stringify({ error: "Product not found." }), { status: 404 });
      } else {
        if (input.action !== "product.create" && input.action !== "product.update") {
          throw new Error("Unsupported product action.");
        }
        const category = await db.selectFrom("productCategories").select("id")
          .where("id", "=", input.categoryId).where("active", "=", true).executeTakeFirst();
        if (!category) return new Response(superjson.stringify({ error: "Choose an active product category." }), { status: 400 });
        const slug = slugify(input.name);
        if (!slug) return new Response(superjson.stringify({ error: "Enter a product name containing letters or numbers." }), { status: 400 });
        if (input.availability === "in_stock" && (input.stockQuantity === undefined || input.stockQuantity === null || input.stockQuantity < 1)) {
          return new Response(superjson.stringify({ error: "Set a positive stock quantity or choose a different availability status." }), { status: 400 });
        }
        await db.transaction().execute(async (trx) => {
          const values = {
            categoryId: input.categoryId,
            name: input.name,
            slug,
            description: input.description,
            specifications: input.specifications,
            imageUrl: imageValue(input.imageUrl),
            imageAlt: input.imageAlt || null,
            price: input.price ?? null,
            currency: input.currency,
            availability: input.availability,
            stockQuantity: input.stockQuantity ?? null,
            sortOrder: input.sortOrder,
            published: input.published,
            active: true,
            updatedAt: now,
          };
          const row = input.action === "product.create"
            ? await trx.insertInto("products").values(values).returning("id").executeTakeFirstOrThrow()
            : await trx.updateTable("products").set(values).where("id", "=", input.id).returning("id").executeTakeFirst();
          if (!row) throw new CatalogueRecordNotFoundError("Product not found.");
          await trx.insertInto("auditLogs").values({
            actorId: user.id, action: `catalog.product.${input.action.endsWith("create") ? "created" : "updated"}`,
            entityType: "product", entityId: row.id, details: { name: input.name },
          }).execute();
        });
      }
    } else if (input.action === "service.archive") {
      const result = await db.transaction().execute(async (trx) => {
        const row = await trx.updateTable("solutionServices")
          .set({ active: false, updatedAt: now })
          .where("id", "=", input.id)
          .returning("id")
          .executeTakeFirst();
        if (!row) return false;
        await trx.insertInto("auditLogs").values({
          actorId: user.id, action: "catalog.service.archived",
          entityType: "solution_service", entityId: row.id, details: {},
        }).execute();
        return true;
      });
      if (!result) return new Response(superjson.stringify({ error: "Service not found." }), { status: 404 });
    } else {
      if (input.action !== "service.create" && input.action !== "service.update") {
        throw new Error("Unsupported service action.");
      }
      const slug = slugify(input.name);
      if (!slug) return new Response(superjson.stringify({ error: "Enter a service name containing letters or numbers." }), { status: 400 });
      await db.transaction().execute(async (trx) => {
        const values = {
          name: input.name, slug, description: input.description,
          iconKey: input.iconKey, sortOrder: input.sortOrder, active: true, updatedAt: now,
        };
        const row = input.action === "service.create"
          ? await trx.insertInto("solutionServices").values(values).returning("id").executeTakeFirstOrThrow()
          : await trx.updateTable("solutionServices").set(values).where("id", "=", input.id).returning("id").executeTakeFirst();
        if (!row) throw new CatalogueRecordNotFoundError("Service not found.");
        await trx.insertInto("auditLogs").values({
          actorId: user.id, action: `catalog.service.${input.action.endsWith("create") ? "created" : "updated"}`,
          entityType: "solution_service", entityId: row.id, details: { name: input.name },
        }).execute();
      });
    }

    return new Response(superjson.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return new Response(superjson.stringify({ error: "Please check the catalogue details and try again." }), { status: 400 });
    }
    if (error instanceof CatalogueRecordNotFoundError) {
      return new Response(superjson.stringify({ error: error.message }), { status: 404 });
    }
    if (hasErrorCode(error, "23505")) {
      return new Response(superjson.stringify({ error: "A catalogue item with this name already exists." }), { status: 409 });
    }
    console.error("Catalogue update failed", error);
    return new Response(superjson.stringify({
      error: "Unable to update the catalogue.",
    }), {
      status: getHttpErrorStatus(error, 500),
      headers: { "Content-Type": "application/json" },
    });
  }
}
