import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";

const defaults = {
  headline: "Power your space.|Secure what matters.|Stay connected.",
  intro: "Discover dependable backup power, CCTV and security, computers and business technology—supported by professional installation, maintenance and responsive technical support.",
  heroImage: "/_cdn/static/640e8b0f-a5cd-4742-b56e-da30fcf1cd95.png",
  phone: "+234 813 494 7144",
  email: "softinfotech22@gmail.com",
  address: "14, Lake Chad Crescent, Maitama, Abuja",
  announcement: "",
  news: "Inverter maintenance | CCTV and security systems | Business technology trends",
};

export async function handle(request: Request) {
  try {
    let canManageMedia = false;
    try {
      const { user } = await getServerUserSession(request);
      canManageMedia = user.role === "admin" || user.role === "super_admin";
    } catch {
      // Public visitors receive active media only.
    }
    const galleryQuery = db.selectFrom("homepageGallery").select(["id", "imageUrl", "mediaType", "targetUrl", "caption", "altText", "sortOrder", "active"]).orderBy("sortOrder", "asc").limit(canManageMedia ? 100 : 3);
    const [setting, gallery] = await Promise.all([
      db.selectFrom("appSettings").select("value").where("key", "=", "homepage_content").executeTakeFirst(),
      (canManageMedia ? galleryQuery : galleryQuery.where("active", "=", true)).execute(),
    ]);
    const content = setting?.value && typeof setting.value === "object" && !Array.isArray(setting.value)
      ? { ...defaults, ...(setting.value as Record<string, unknown>) }
      : defaults;
    return new Response(superjson.stringify({ content, gallery }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } });
  } catch (error) {
    console.error("Homepage content unavailable", error);
    return new Response(superjson.stringify({ content: defaults, gallery: [] }), { headers: { "Content-Type": "application/json" } });
  }
}
