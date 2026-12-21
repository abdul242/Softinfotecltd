import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const schema = z.object({
  action: z.enum(["subscribe", "unsubscribe"]),
  identity: z.string().min(8).max(4096),
  subscription: z.record(z.string(), z.unknown()).optional(),
});

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const input = schema.parse(await request.json());
    if (input.action === "unsubscribe") {
      await db.deleteFrom("pushSubscriptions")
        .where("userId", "=", String(user.id))
        .where("identity", "=", input.identity)
        .execute();
      return Response.json({ ok: true });
    }

    if (!input.subscription) return Response.json({ error: "Push subscription is required." }, { status: 400 });
    const subscription = input.subscription as Record<string, unknown>;
    const webEndpoint = typeof subscription.endpoint === "string" ? subscription.endpoint : "";
    const fcmToken = typeof subscription.fcmToken === "string" ? subscription.fcmToken : "";
    const apnsToken = typeof subscription.apnsToken === "string" ? subscription.apnsToken : "";
    if (![webEndpoint, fcmToken, apnsToken].includes(input.identity)) {
      return Response.json({ error: "Subscription identity does not match the submitted subscription." }, { status: 400 });
    }
    if (webEndpoint && !(subscription.keys && typeof subscription.keys === "object")) {
      return Response.json({ error: "Web push keys are missing." }, { status: 400 });
    }
    const platform = typeof subscription.platform === "string" ? subscription.platform : "web";
    await db.insertInto("pushSubscriptions").values({
      userId: String(user.id),
      identity: input.identity,
      subscription: subscription as any,
      platform,
      updatedAt: new Date(),
    }).onConflict(oc => oc.column("identity").doUpdateSet({
      userId: String(user.id),
      subscription: subscription as any,
      platform,
      updatedAt: new Date(),
    })).execute();
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Push subscription update failed", error);
    return Response.json({ error: error instanceof Error ? error.message : "Unable to update push subscription." }, { status: getHttpErrorStatus(error) });
  }
}

