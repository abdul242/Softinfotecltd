import superjson from "superjson";
import type { ProductCatalogResponse } from "../helpers/commercialTypes";

export type OutputType = ProductCatalogResponse;

export async function getProductCatalog(
  init?: RequestInit,
  mode: "public" | "manage" = "public",
): Promise<OutputType> {
  const response = await fetch(
    mode === "manage" ? "/_api/products?mode=manage" : "/_api/products",
    init,
  );
  const data = superjson.parse<OutputType & { error?: string }>(
    await response.text(),
  );
  if (!response.ok) throw new Error(data.error || "Unable to load products.");
  return data;
}
