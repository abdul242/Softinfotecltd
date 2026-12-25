import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { NotAuthenticatedError } from "../helpers/getSetServerSession";

function textSpecifications(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] =>
      typeof entry[1] === "string",
    ),
  );
}

export async function handle(request: Request) {
  try {
    const canManage = new URL(request.url).searchParams.get("mode") === "manage";
    if (canManage) {
      const { user } = await getServerUserSession(request);
      if (user.role !== "admin" && user.role !== "super_admin") {
        return new Response(superjson.stringify({ error: "Administrator access required." }), { status: 403 });
      }
    }

    let categoryQuery = db
      .selectFrom("productCategories")
      .select(["id", "name", "slug", "description", "imageUrl", "sortOrder", "active"])
      .orderBy("sortOrder")
      .orderBy("id")
      .limit(100);
    let productQuery = db
      .selectFrom("products as p")
      .innerJoin("productCategories as c", "c.id", "p.categoryId")
      .select([
        "p.id",
        "p.categoryId",
        "c.name as categoryName",
        "p.name",
        "p.slug",
        "p.description",
        "p.specifications",
        "p.imageUrl",
        "p.imageAlt",
        "p.price",
        "p.currency",
        "p.availability",
        "p.stockQuantity",
        "p.sortOrder",
        "p.active",
        "p.published",
      ])
      .orderBy("p.sortOrder")
      .orderBy("p.id")
      .limit(500);
    let serviceQuery = db
      .selectFrom("solutionServices")
      .select(["id", "name", "slug", "description", "iconKey", "sortOrder", "active"])
      .orderBy("sortOrder")
      .orderBy("id")
      .limit(100);

    if (!canManage) {
      categoryQuery = categoryQuery.where("active", "=", true);
      productQuery = productQuery
        .where("p.active", "=", true)
        .where("p.published", "=", true)
        .where("c.active", "=", true);
      serviceQuery = serviceQuery.where("active", "=", true);
    }

    const [categories, rows, services] = await Promise.all([
      categoryQuery.execute(),
      productQuery.execute(),
      serviceQuery.execute(),
    ]);
    const products = rows.map((product) => ({
      ...product,
      id: String(product.id),
      categoryId: String(product.categoryId),
      specifications: textSpecifications(product.specifications),
      price: product.price === null ? null : String(product.price),
      stockQuantity: product.stockQuantity === null ? null : Number(product.stockQuantity),
    }));

    return new Response(superjson.stringify({
      categories: categories.map((category) => ({ ...category, id: String(category.id) })),
      products,
      services: services.map((service) => ({ ...service, id: String(service.id) })),
    }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": canManage
          ? "private, no-store"
          : "public, max-age=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    if (error instanceof NotAuthenticatedError) {
      return new Response(superjson.stringify({ error: "Authentication required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
    console.error("Product catalogue unavailable", error);
    return new Response(superjson.stringify({ error: "Unable to load the product catalogue." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
