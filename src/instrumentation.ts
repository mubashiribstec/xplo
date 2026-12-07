/**
 * Next.js instrumentation hook — called once at server startup.
 * Only Node.js runtime: initialises the Pino logger and installs
 * process-level exception handlers so crashes are captured before the
 * process manager (PM2/Docker/systemd) restarts the app.
 */

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  try {
    const { initLogger } = await import("@/lib/logger.server");
    await initLogger();
  } catch {
    // Logger init must never prevent the server from starting
  }

  const { logError } = await import("@/lib/log-error");
  const { isClientDisconnect } = await import("@/lib/client-disconnect");

  process.on("uncaughtException", (err: Error) => {
    // A visitor's connection closing mid-request (closed tab, cancelled
    // fetch) surfaces here as `Error: aborted` / ECONNRESET. It is not a
    // server fault: exiting on it let any visitor restart the server.
    // A reset on one of our own outbound sockets (database, cache) shows the
    // same codes; keep a WARN of those, but never exit for them.
    if (isClientDisconnect(err)) {
      if (err.message !== "aborted") {
        logError({ source: "SERVER", level: "WARN", message: err.message, stack: err.stack, route: "process:uncaughtException" });
      }
      return;
    }
    logError({
      source:  "SERVER",
      level:   "ERROR",
      message: err.message ?? String(err),
      stack:   err.stack,
      route:   "process:uncaughtException",
    }).finally(() => {
      // On a server, let the process manager (Docker) restart after a brief
      // flush window. Vercel manages its own function instances.
      if (!process.env.VERCEL) setTimeout(() => process.exit(1), 500).unref();
    });
  });

  process.on("unhandledRejection", (reason: unknown) => {
    if (isClientDisconnect(reason)) return;
    const err = reason instanceof Error ? reason : new Error(String(reason));
    logError({
      source:  "SERVER",
      level:   "ERROR",
      message: err.message,
      stack:   err.stack,
      route:   "process:unhandledRejection",
    });
  });
}

/**
 * Server errors Next.js itself catches (renders, route handlers, server
 * actions, the proxy) go to the error log and, when configured, the alert
 * webhook. Awaited, as the Next docs require for async work here.
 */
export async function onRequestError(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const err = error instanceof Error ? error : new Error(String(error));
  const { logError } = await import("@/lib/log-error");
  await logError({
    source: "SERVER",
    level: "ERROR",
    message: err.message,
    stack: err.stack,
    route: context.routePath,
    httpMethod: request.method,
    requestPath: request.path,
  });
}

