import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";

const defaults = {
  headline: "Power your space.|Secure what matters.|Stay connected.",
  intro: "Discover dependable backup power, CCTV and security, computers and business technology—supported by professional installation, maintenance and responsive technical support.",
  heroImage: "/_cdn/static/640e8b0f-a5cd-4742-b56e-da30fcf1cd95.png",
  phone: "+234 813 494 7144",
   10	  email: "softinfotech22@gmail.com",
   11	  address: "14, Lake Chad Crescent, Maitama, Abuja",
   12	  announcement: "",
   13	  news: "Inverter maintenance | CCTV and security systems | Business technology trends",
   14	};
   15	
   16	export async function handle(request: Request) {
   17	  try {
   18	    let canManageMedia = false;
   19	    try {
   20	      const { user } = await getServerUserSession(request);
   21	      canManageMedia = user.role === "admin" || user.role === "super_admin";
   22	    } catch {
   23	      // Public visitors receive active media only.
   24	    }
   25	    const galleryQuery = db.selectFrom("homepageGallery").select(["id", "imageUrl", "mediaType", "targetUrl", "caption", "altText", "sortOrder", "active"]).orderBy("sortOrder", "asc").limit(canManageMedia ? 100 : 8);
   26	    const [setting, gallery] = await Promise.all([
   27	      db.selectFrom("appSettings").select("value").where("key", "=", "homepage_content").executeTakeFirst(),
   28	      (canManageMedia ? galleryQuery : galleryQuery.where("active", "=", true)).execute(),
   29	    ]);
   30	    const content = setting?.value && typeof setting.value === "object" && !Array.isArray(setting.value)
   31	      ? { ...defaults, ...(setting.value as Record<string, unknown>) }
   32	      : defaults;
   33	    return new Response(superjson.stringify({ content, gallery }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } });
   34	  } catch (error) {
   35	    console.error("Homepage content unavailable", error);
   36	    return new Response(superjson.stringify({ content: defaults, gallery: [] }), { headers: { "Content-Type": "application/json" } });
   37	  }
   38	}
   39	

