import { z } from "zod";
import { api } from "@/lib/api";

export const pushConfigSchema = z.object({
  configured: z.boolean(),
  public_key: z.string().nullable().optional(),
});

export const notificationStatusSchema = z.object({
  configured: z.boolean(),
  enabled: z.boolean(),
  subscriptions: z.number().int().nonnegative().default(0),
});

export type PushConfig = z.infer<typeof pushConfigSchema>;
export type NotificationStatus = z.infer<typeof notificationStatusSchema>;

const unsubscribeResponseSchema = z.object({ removed: z.boolean() });

export interface SerializedPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export function serializeSubscription(sub: PushSubscription): SerializedPushSubscription | null {
  const json = sub.toJSON();
  const endpoint = json.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!endpoint || !p256dh || !auth) return null;
  return { endpoint, keys: { p256dh, auth } };
}

export function fetchPushConfig(signal?: AbortSignal) {
  return api("push/config", pushConfigSchema, { signal });
}

export function fetchMatchNotificationStatus(matchId: string, token: string, signal?: AbortSignal) {
  return api(
    "matches/" + encodeURIComponent(matchId) + "/notifications",
    notificationStatusSchema,
    { token, signal },
  );
}

export function saveMatchNotificationPreference(
  matchId: string,
  token: string,
  subscription: SerializedPushSubscription,
  enabled: boolean,
) {
  return api(
    "matches/" + encodeURIComponent(matchId) + "/notifications",
    notificationStatusSchema,
    { token, body: { subscription, enabled } },
  );
}

export function unsubscribePushDevice(token: string, endpoint: string) {
  return api("push/unsubscribe", unsubscribeResponseSchema, { token, body: { endpoint } });
}
