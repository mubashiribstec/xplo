import { describe, it, expect } from "vitest";
import { checkoutAvailable, mockPaymentsEnabled } from "@/core/adapters/payment";

describe("mock payment gate", () => {
  it("is off unless PAYMENT_MOCK is set", () => {
    expect(mockPaymentsEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(mockPaymentsEnabled({ PAYMENT_MOCK: "true", NODE_ENV: "development" })).toBe(true);
    expect(mockPaymentsEnabled({ PAYMENT_MOCK: "false", NODE_ENV: "development" })).toBe(false);
  });

  it("is never on in production", () => {
    expect(mockPaymentsEnabled({ PAYMENT_MOCK: "true", NODE_ENV: "production" })).toBe(false);
  });

  it("offers checkout only when a provider can really complete it", () => {
    expect(checkoutAvailable({ PAYMENT_PROVIDER: "mock", NODE_ENV: "production", PAYMENT_MOCK: "true" })).toBe(false);
    expect(checkoutAvailable({ PAYMENT_PROVIDER: "mock", NODE_ENV: "development", PAYMENT_MOCK: "true" })).toBe(true);
    // Real providers are not implemented yet: no checkout rather than a throw.
    expect(checkoutAvailable({ PAYMENT_PROVIDER: "jazzcash", NODE_ENV: "production" })).toBe(false);
  });
});
