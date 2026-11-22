import { describe, it, expect } from "vitest";
import { clientIp } from "@/lib/client-ip";

const req = (headers: Record<string, string>) => ({ headers: new Headers(headers) });
const spoofed = {
  "x-nf-client-connection-ip": "7.7.7.7",
  "cf-connecting-ip": "5.5.5.5",
  "x-forwarded-for": "8.8.8.8, 9.9.9.9",
};

describe("clientIp", () => {
  it("on Vercel uses x-real-ip, which Vercel sets itself", () => {
    expect(clientIp(req({ ...spoofed, "x-real-ip": "1.2.3.4" }), { vercel: true })).toBe("1.2.3.4");
    expect(clientIp(req(spoofed), { vercel: true })).toBe("unknown");
  });

  it("elsewhere uses the operator's trusted header", () => {
    expect(clientIp(req({ ...spoofed, "x-real-ip": "6.6.6.6" }), { vercel: false, trustedHeader: "x-real-ip" })).toBe("6.6.6.6");
  });

  it("does not trust headers a client can send unless configured", () => {
    expect(clientIp(req({ ...spoofed, "x-real-ip": "6.6.6.6" }), { vercel: false, trustedHeader: "" })).toBe("9.9.9.9");
  });

  it("falls back to the last forwarded hop, then unknown", () => {
    expect(clientIp(req({ "x-forwarded-for": "8.8.8.8, 10.0.0.1" }), { vercel: false, trustedHeader: "" })).toBe("10.0.0.1");
    expect(clientIp(req({}), { vercel: false, trustedHeader: "" })).toBe("unknown");
  });
});
