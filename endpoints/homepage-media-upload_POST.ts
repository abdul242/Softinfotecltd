import superjson from "superjson";
import { z } from "zod";
import { upload } from "@floot/storage";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({ fileName: z.string().trim().min(1).max(180), contentType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm", "video/quicktime"]), sizeBytes: z.number().int().positive().max(100 * 1024 * 1024) });

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
    const input = schema.parse(superjson.parse(await request.text()));
    const safeName = input.fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").slice(-100);
    const ext = input.contentType.startsWith("video/") ? "mp4" : input.contentType.split("/")[1].replace("jpeg", "jpg");
    const filename = `homepage-ads/${Date.now()}-${safeName || `ad.${ext}`}`;
    const result = await upload({ visibility: "public", filename, contentType: input.contentType, sizeBytes: input.sizeBytes, cacheControl: "public, max-age=300" });
    if (!result.ok) return new Response(superjson.stringify({ error: result.error.message }), { status: 400 });
    return new Response(superjson.stringify({ uploadUrl: result.presignedUrl, headers: result.headers, publicUrl: result.url, filename }), { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("Homepage media upload failed", error);
    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to prepare media upload." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
  }
}

