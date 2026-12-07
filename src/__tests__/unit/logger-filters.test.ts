import { describe, it, expect } from "vitest";
import { isIgnorableFetchFailure, isNavigatingClick } from "@/lib/logger.client";

const networkError = new TypeError("Failed to fetch");
const abortError = Object.assign(new Error("The user aborted a request."), { name: "AbortError" });

describe("isIgnorableFetchFailure", () => {
  it("ignores cancelled requests", () => {
    expect(isIgnorableFetchFailure("/api/x", undefined, "/api/x", abortError)).toBe(true);
    const ctrl = new AbortController();
    ctrl.abort();
    expect(isIgnorableFetchFailure("/api/x", { signal: ctrl.signal }, "/api/x", networkError)).toBe(true);
  });

  it("ignores Next.js router requests", () => {
    expect(isIgnorableFetchFailure("/m?_rsc=abc12", undefined, "/m?_rsc=abc12", networkError)).toBe(true);
    expect(isIgnorableFetchFailure("/m?x=1&_rsc=abc12", undefined, "/m", networkError)).toBe(true);
    expect(isIgnorableFetchFailure("/m", { headers: { RSC: "1" } }, "/m", networkError)).toBe(true);
    expect(isIgnorableFetchFailure("/m", { headers: [["rsc", "1"]] }, "/m", networkError)).toBe(true);
    expect(isIgnorableFetchFailure("/m", { headers: new Headers({ RSC: "1" }) }, "/m", networkError)).toBe(true);
  });

  it("still reports a real network failure of the app's own API", () => {
    expect(isIgnorableFetchFailure("/api/listings", { method: "POST" }, "/api/listings", networkError)).toBe(false);
  });
});

function fakeEl(tag: string, attrs: Record<string, string> = {}) {
  return {
    tagName: tag.toUpperCase(),
    getAttribute: (n: string) => (n in attrs ? attrs[n] : null),
    hasAttribute: (n: string) => n in attrs,
  } as unknown as Element;
}

const here = "https://xplo.example/admin/listings?tab=pending";

describe("isNavigatingClick", () => {
  it("treats a link to another page as navigation, not a possible dead click", () => {
    expect(isNavigatingClick(fakeEl("a", { href: "/admin/users" }), here)).toBe(true);
    expect(isNavigatingClick(fakeEl("a", { href: "/admin/listings?tab=all" }), here)).toBe(true);
    expect(isNavigatingClick(fakeEl("a", { href: "https://other.example/" }), here)).toBe(true);
    expect(isNavigatingClick(fakeEl("a", { href: "/x", target: "_blank" }), here)).toBe(true);
  });

  it("watches buttons and links that stay on the same page", () => {
    expect(isNavigatingClick(fakeEl("button"), here)).toBe(false);
    expect(isNavigatingClick(fakeEl("a", { href: "#filters" }), here)).toBe(false);
    expect(isNavigatingClick(fakeEl("a", { href: "/admin/listings?tab=pending" }), here)).toBe(false);
    expect(isNavigatingClick(fakeEl("a"), here)).toBe(false);
  });

  it("skips clicks with a modifier key (open in new tab)", () => {
    expect(isNavigatingClick(fakeEl("button"), here, { ctrl: true })).toBe(true);
  });
});

import { isClientDisconnect } from "@/lib/client-disconnect";

describe("isClientDisconnect", () => {
  it("recognises a visitor's connection closing mid-request", () => {
    expect(isClientDisconnect(Object.assign(new Error("aborted"), { code: "ECONNRESET" }))).toBe(true);
    expect(isClientDisconnect(new Error("aborted"))).toBe(true);
    expect(isClientDisconnect(Object.assign(new Error("write EPIPE"), { code: "EPIPE" }))).toBe(true);
  });

  it("does not hide real server errors", () => {
    expect(isClientDisconnect(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isClientDisconnect(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }))).toBe(false);
    expect(isClientDisconnect(undefined)).toBe(false);
    expect(isClientDisconnect("aborted")).toBe(false);
  });
});
