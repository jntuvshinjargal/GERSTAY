/**
 * Server start-up and error reporting (Next.js instrumentation hook).
 *
 * - register(): checks the production configuration once at start-up. Missing
 *   essentials stop the server with a clear message instead of failing on the
 *   first request; missing optional services are logged as warnings.
 * - onRequestError(): every uncaught error in a page, Server Action, Route
 *   Handler or the proxy is logged as one structured `request.error` line
 *   (with the digest shown to the user), which log-based alerting can watch.
 *   To use an error tracker (Sentry, etc.), forward from here.
 */
import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { checkProductionEnv } = await import("./server/env-check");
  checkProductionEnv();
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { log } = await import("./server/log");
  log.error("request.error", {
    err,
    digest: err && typeof err === "object" && "digest" in err ? err.digest : undefined,
    method: request.method,
    // Path without the query string: queries can carry personal data.
    path: request.path.split("?")[0],
    route: context.routePath,
    routeType: context.routeType,
    source: context.renderSource,
  });
};
