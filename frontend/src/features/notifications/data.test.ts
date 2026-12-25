import { describe, expect, test } from "bun:test";
import { notificationStatusSchema, pushConfigSchema, urlBase64ToUint8Array } from "./data";

describe("notifications data helpers", () => {
  test("decodes URL-safe base64 VAPID keys into bytes", () => {
    const bytes = urlBase64ToUint8Array("AQAB-_8");
    expect(Array.from(bytes)).toEqual([1, 0, 1, 251, 255]);
  });

  test("validates push config and preference status schemas", () => {
    expect(pushConfigSchema.parse({ configured: false, public_key: null })).toEqual({
      configured: false,
      public_key: null,
    });
    expect(
      notificationStatusSchema.parse({ configured: true, enabled: true, subscriptions: 1 }),
    ).toEqual({
      configured: true,
      enabled: true,
      subscriptions: 1,
    });
  });
});
