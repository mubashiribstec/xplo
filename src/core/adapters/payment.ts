/**
 * PaymentProvider interface — provider-agnostic billing adapter.
 * Swap MockPaymentProvider for StripePaymentProvider (or JazzCash/Easypaisa)
 * by changing the PAYMENT_PROVIDER env var and implementing the interface.
 */

export interface CheckoutSession {
  sessionId: string;
  url: string;
}

export interface WebhookEvent {
  type: "subscription.activated" | "subscription.cancelled" | "subscription.past_due" | "subscription.expired";
  eventId: string;
  shopId: string;
  externalRef: string;
  periodEnd?: Date;
}

export interface PaymentProvider {
  createCheckout(opts: {
    shopId: string;
    planKey: "PREMIUM";
    successUrl: string;
    cancelUrl: string;
  }): Promise<CheckoutSession>;

  handleWebhook(rawBody: string, signature: string): Promise<WebhookEvent | null>;

  cancelSubscription(externalRef: string): Promise<void>;
}

export class MockPaymentProvider implements PaymentProvider {
  async createCheckout(opts: {
    shopId: string;
    planKey: "PREMIUM";
    successUrl: string;
    cancelUrl: string;
  }): Promise<CheckoutSession> {
    const sessionId = `mock_${opts.shopId}_${Date.now()}`;
    const url = `/api/billing/mock-confirm?session=${sessionId}&shopId=${opts.shopId}&success=${encodeURIComponent(opts.successUrl)}`;
    return { sessionId, url };
  }

  /**
   * Mock events must carry `x-webhook-signature: hex(HMAC-SHA256(rawBody,
   * BILLING_WEBHOOK_SECRET))`. Without a real secret configured, every event
   * is rejected — otherwise anyone could POST "subscription.activated" for
   * any shop.
   */
  async handleWebhook(rawBody: string, signature: string): Promise<WebhookEvent | null> {
    if (!verifyWebhookSignature(rawBody, signature)) return null;
    try {
      const data = JSON.parse(rawBody) as {
        type?: string;
        shopId?: string;
        externalRef?: string;
        periodEnd?: string;
        eventId?: string;
      };
      if (!data.type || !data.shopId || !data.externalRef) return null;
      // Use provided eventId; fall back to a deterministic hash of type+ref+body length
      const eventId = data.eventId ?? `mock_${data.type}_${data.externalRef}_${rawBody.length}`;
      return {
        type: data.type as WebhookEvent["type"],
        eventId,
        shopId: data.shopId,
        externalRef: data.externalRef,
        periodEnd: data.periodEnd ? new Date(data.periodEnd) : undefined,
      };
    } catch {
      return null;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async cancelSubscription(_externalRef: string): Promise<void> {
    // Mock: no-op — subscription expires at period end
  }
}

const PLACEHOLDER_SECRETS = new Set(["REPLACE", "REPLACE_WITH_RANDOM_SECRET"]);

/** Constant-time check of a hex HMAC-SHA256 signature over the raw body. */
export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.BILLING_WEBHOOK_SECRET ?? "";
  if (secret.length < 16 || PLACEHOLDER_SECRETS.has(secret)) return false;
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const crypto = require("crypto") as typeof import("crypto");
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

/** Providers with a working integration. None yet: see the audit, P-01. */
const IMPLEMENTED_PROVIDERS = new Set<string>();

/**
 * Whether the mock provider may complete a checkout. It activates Premium
 * without taking money, so it needs PAYMENT_MOCK=true and is refused in
 * production whatever the flag says.
 */
export function mockPaymentsEnabled(
  env: { PAYMENT_MOCK?: string; NODE_ENV?: string } = process.env,
): boolean {
  const flag = (env.PAYMENT_MOCK ?? "").trim().toLowerCase();
  return ["true", "1", "yes", "on"].includes(flag) && env.NODE_ENV !== "production";
}

/** Whether a shop owner can start a paid checkout on this deployment. */
export function checkoutAvailable(
  env: { PAYMENT_PROVIDER?: string; PAYMENT_MOCK?: string; NODE_ENV?: string } = process.env,
): boolean {
  const provider = env.PAYMENT_PROVIDER ?? "mock";
  if (provider === "mock") return mockPaymentsEnabled(env);
  return IMPLEMENTED_PROVIDERS.has(provider);
}

export function getPaymentProvider(): PaymentProvider {
  const provider = process.env.PAYMENT_PROVIDER ?? "mock";
  if (provider === "mock") return new MockPaymentProvider();
  throw new Error(`Payment provider "${provider}" not yet implemented. Set PAYMENT_PROVIDER=mock for development.`);
}
