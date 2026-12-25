import { upload } from "@floot/storage";
import { randomBytes } from "crypto";
import superjson from "superjson";
import { ZodError, z } from "zod";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({
  fileName: z.string().trim().min(1).max(180),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp", "image/avif"]),
  sizeBytes: z.number().int().positive().max(15 * 1024 * 1024),
});

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin" && user.role !== "super_admin") {
      return new Response(superjson.stringify({ error: "Administrator access required." }), { status: 403 });
    }
    const input = schema.parse(superjson.parse(await request.text()));
    const safeName = input.fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").slice(-100);
    const filename = `catalog/${Date.now()}-${randomBytes(6).toString("hex")}-${safeName || "product-image"}`;
    const result = await upload({
      visibility: "public",
      filename,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      cacheControl: "public, max-age=31536000, immutable",
    });
    if (!result.ok) {
      return new Response(superjson.stringify({ error: result.error.message }), { status: 400 });
    }
    return new Response(superjson.stringify({
      uploadUrl: result.presignedUrl,
      headers: result.headers,
      publicUrl: result.url,
    }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return new Response(superjson.stringify({ error: "Choose a JPG, PNG, WebP or AVIF image under 15 MB." }), { status: 400 });
    }
    console.error("Catalogue image upload failed", error);
    return new Response(superjson.stringify({ error: "Unable to prepare catalogue image upload." }), {
      status: getHttpErrorStatus(error, 500),
      headers: { "Content-Type": "application/json" },
    });
  }
}
