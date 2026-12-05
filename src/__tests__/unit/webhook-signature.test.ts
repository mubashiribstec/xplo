import { describe, it, expect, afterEach } from "vitest";
import { createHmac } from "crypto";
import { verifyWebhookSignature, MockPaymentProvider } from "@/core/adapters/payment";

const SECRET = "test-webhook-secret-0123456789abcdef";
const body = JSON.stringify({ type: "subscription.activated", shopId: "s1", externalRef: "r1" });
const sign = (b: string, k = SECRET) => createHmac("sha256", k).update(b).digest("hex");

describe("verifyWebhookSignature", () => {
  const prev = process.env.BILLING_WEBHOOK_SECRET;
  afterEach(() => { process.env.BILLING_WEBHOOK_SECRET = prev; });

  it("accepts a correct signature", () => {
    process.env.BILLING_WEBHOOK_SECRET = SECRET;
    expect(verifyWebhookSignature(body, sign(body))).toBe(true);
  });
  it("rejects wrong, missing or malformed signatures", () => {
    process.env.BILLING_WEBHOOK_SECRET = SECRET;
    expect(verifyWebhookSignature(body, sign(body, "another-secret-0123456789"))).toBe(false);
    expect(verifyWebhookSignature(body + " ", sign(body))).toBe(false);
    expect(verifyWebhookSignature(body, "")).toBe(false);
    expect(verifyWebhookSignature(body, "zz")).toBe(false);
  });
  it("rejects everything when the secret is unset or a placeholder", () => {
    for (const s of [undefined, "", "REPLACE", "short"]) {
      if (s === undefined) delete process.env.BILLING_WEBHOOK_SECRET; else process.env.BILLING_WEBHOOK_SECRET = s;
      expect(verifyWebhookSignature(body, sign(body, s ?? ""))).toBe(false);
    }
  });
  it("mock provider ignores unsigned events", async () => {
    process.env.BILLING_WEBHOOK_SECRET = SECRET;
    const p = new MockPaymentProvider();
    expect(await p.handleWebhook(body, "")).toBeNull();
    expect((await p.handleWebhook(body, sign(body)))?.shopId).toBe("s1");
  });
});
