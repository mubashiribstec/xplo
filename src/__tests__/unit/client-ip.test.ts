import { describe, it, expect } from "vitest";
import { clientIp } from "@/lib/client-ip";

const req = (headers: Record<string, string>) => ({ headers: new Headers(headers) });
const spoofed = {
  "x-real-ip": "6.6.6.6",
  "x-nf-client-connection-ip": "7.7.7.7",
  "x-forwarded-for": "8.8.8.8, 9.9.9.9",
};

describe("clientIp", () => {
  it("on Cloudflare trusts cf-connecting-ip and nothing a client can send", () => {
    expect(clientIp(req({ ...spoofed, "cf-connecting-ip": "1.2.3.4" }), { cloudflare: true })).toBe("1.2.3.4");
    expect(clientIp(req(spoofed), { cloudflare: true })).toBe("unknown");
  });

  it("elsewhere uses the operator's trusted header", () => {
    expect(clientIp(req(spoofed), { cloudflare: false, trustedHeader: "x-real-ip" })).toBe("6.6.6.6");
  });

  it("does not trust x-real-ip or the Netlify header unless configured", () => {
    expect(clientIp(req(spoofed), { cloudflare: false, trustedHeader: "" })).toBe("9.9.9.9");
  });

  it("falls back to the last forwarded hop, then unknown", () => {
    expect(clientIp(req({ "x-forwarded-for": "8.8.8.8, 10.0.0.1" }), { cloudflare: false, trustedHeader: "" })).toBe("10.0.0.1");
    expect(clientIp(req({}), { cloudflare: false, trustedHeader: "" })).toBe("unknown");
  });
});
