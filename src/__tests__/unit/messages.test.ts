import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import ur from "../../../messages/ur.json";
import { LOCALES } from "@/i18n/locales";

function keys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("translations", () => {
  it("offers only languages that have a full message file", () => {
    expect([...LOCALES].sort()).toEqual(["en", "ur"]);
  });

  it("has the same keys in English and Urdu", () => {
    const enKeys = keys(en).sort();
    const urKeys = keys(ur).sort();
    expect(urKeys.filter((k) => !enKeys.includes(k))).toEqual([]);
    expect(enKeys.filter((k) => !urKeys.includes(k))).toEqual([]);
  });

  it("has no empty Urdu strings", () => {
    const flat = (o: Record<string, unknown>): string[] =>
      Object.values(o).flatMap((v) => (v && typeof v === "object" ? flat(v as Record<string, unknown>) : [String(v)]));
    expect(flat(ur).filter((s) => s.trim() === "")).toEqual([]);
  });

  it("keeps placeholders the same in both languages", () => {
    const en_ = en as Record<string, unknown>;
    const ur_ = ur as Record<string, unknown>;
    const get = (o: Record<string, unknown>, path: string) =>
      path.split(".").reduce<unknown>((acc, k) => (acc as Record<string, unknown>)?.[k], o);
    // Simple {name} placeholders (ICU plural bodies are checked by their outer argument).
    const args = (s: string) => [...new Set([...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort();
    const mismatched = keys(en_).filter((k) => {
      const a = get(en_, k);
      const b = get(ur_, k);
      return typeof a === "string" && typeof b === "string" && args(a).join() !== args(b).join();
    });
    expect(mismatched).toEqual([]);
  });
});
