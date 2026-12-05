import { z } from "zod";

/**
 * An absolute http(s) URL. Zod's .url() alone also accepts "javascript:" and
 * "data:" URLs, which are dangerous when rendered into an href.
 */
export const httpUrl = (max = 500) =>
  z
    .string()
    .max(max)
    .url()
    .refine((u) => /^https?:\/\//i.test(u), "Must be an http(s) URL");
