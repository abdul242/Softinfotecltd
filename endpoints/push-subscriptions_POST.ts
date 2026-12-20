import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({
  action: z.enum(["subscribe", "unsubscribe"]),
  identity: z.string().min(8).max(4096),
  subscription: z.record(z.string(), z.unknown()).optional(),
   10	});
   11	
   12	export async function handle(request: Request) {
   13	  try {
   14	    const { user } = await getServerUserSession(request);
   15	    const input = schema.parse(await request.json());
   16	    if (input.action === "unsubscribe") {
   17	      await db.deleteFrom("pushSubscriptions")
   18	        .where("userId", "=", String(user.id))
   19	        .where("identity", "=", input.identity)
   20	        .execute();
   21	      return Response.json({ ok: true });
   22	    }
   23	
   24	    if (!input.subscription) return Response.json({ error: "Push subscription is required." }, { status: 400 });
   25	    const subscription = input.subscription as Record<string, unknown>;
   26	    const webEndpoint = typeof subscription.endpoint === "string" ? subscription.endpoint : "";
   27	    const fcmToken = typeof subscription.fcmToken === "string" ? subscription.fcmToken : "";
   28	    const apnsToken = typeof subscription.apnsToken === "string" ? subscription.apnsToken : "";
   29	    if (![webEndpoint, fcmToken, apnsToken].includes(input.identity)) {
   30	      return Response.json({ error: "Subscription identity does not match the submitted subscription." }, { status: 400 });
   31	    }
   32	    if (webEndpoint && !(subscription.keys && typeof subscription.keys === "object")) {
   33	      return Response.json({ error: "Web push keys are missing." }, { status: 400 });
   34	    }
   35	    const platform = typeof subscription.platform === "string" ? subscription.platform : "web";
   36	    await db.insertInto("pushSubscriptions").values({
   37	      userId: String(user.id),
   38	      identity: input.identity,
   39	      subscription: subscription as any,
   40	      platform,
   41	      updatedAt: new Date(),
   42	    }).onConflict(oc => oc.column("identity").doUpdateSet({
   43	      userId: String(user.id),
   44	      subscription: subscription as any,
   45	      platform,
   46	      updatedAt: new Date(),
   47	    })).execute();
   48	    return Response.json({ ok: true });
   49	  } catch (error) {
   50	    console.error("Push subscription update failed", error);
   51	    return Response.json({ error: error instanceof Error ? error.message : "Unable to update push subscription." }, { status: getHttpErrorStatus(error) });
   52	  }
   53	}

