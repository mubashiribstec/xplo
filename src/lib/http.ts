import { NextResponse, after } from "next/server";
import { ZodError } from "zod";

export type ApiSuccess<T> = { ok: true; data: T };
export type ApiError = { ok: false; error: string; details?: unknown };
export type ApiResponse<T> = ApiSuccess<T> | ApiError;

export function ok<T>(data: T, status = 200): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ ok: true, data }, { status });
}

export function err(message: string, status = 400, details?: unknown): NextResponse<ApiError> {
  return NextResponse.json({ ok: false, error: message, details }, { status });
}

export function parseError(e: unknown): NextResponse<ApiError> {
  if (e instanceof ZodError) {
    return err("Validation error", 422, e.flatten().fieldErrors);
  }
  if (e instanceof Error) {
    console.error("[API error]", e.message);
  }
  reportServerError(e);
  return err("Internal server error", 500);
}

/**
 * Record an unexpected API error in the error log (and alert webhook) after
 * the response is sent. `after` keeps the work alive on Vercel; outside a
 * request (tests, scripts) it is simply started.
 */
function reportServerError(e: unknown): void {
  const run = async () => {
    const error = e instanceof Error ? e : new Error(String(e));
    const { logError } = await import("@/lib/log-error");
    await logError({ source: "SERVER", level: "ERROR", message: error.message, stack: error.stack, route: "api" });
  };
  try {
    after(run);
  } catch {
    void run().catch(() => {});
  }
}
