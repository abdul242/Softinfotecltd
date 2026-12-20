import superjson from "superjson";
import { z } from "zod";
import { upload } from "@floot/storage";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({ fileName: z.string().trim().min(1).max(180), contentType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm", "video/quicktime"]), sizeBytes: z.number().int().positive().max(100 * 1024 * 1024) });

export async function handle(request: Request) {
   10	  try {
   11	    const { user } = await getServerUserSession(request);
   12	    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
   13	    const input = schema.parse(superjson.parse(await request.text()));
   14	    const safeName = input.fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").slice(-100);
   15	    const ext = input.contentType.startsWith("video/") ? "mp4" : input.contentType.split("/")[1].replace("jpeg", "jpg");
   16	    const filename = `homepage-ads/${Date.now()}-${safeName || `ad.${ext}`}`;
   17	    const result = await upload({ visibility: "public", filename, contentType: input.contentType, sizeBytes: input.sizeBytes, cacheControl: "public, max-age=300" });
   18	    if (!result.ok) return new Response(superjson.stringify({ error: result.error.message }), { status: 400 });
   19	    return new Response(superjson.stringify({ uploadUrl: result.presignedUrl, headers: result.headers, publicUrl: result.url, filename }), { headers: { "Content-Type": "application/json" } });
   20	  } catch (error) {
   21	    console.error("Homepage media upload failed", error);
   22	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to prepare media upload." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   23	  }
   24	}

