import { sql } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { getRedis } from "@/server/redis";

/**
 * Health checks for the load balancer and uptime monitors.
 * GET /api/health          → liveness: the process answers (no dependencies).
 * GET /api/health?ready=1  → readiness: the database answers (and Redis, if
 *                            configured); 503 when a dependency is down.
 * Never cached; reveals no configuration.
 */
const TIMEOUT_MS = 2000;

function within<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS)),
  ]);
}

async function probe(fn: () => Promise<unknown>): Promise<{ ok: boolean; ms: number }> {
  const start = performance.now();
  try {
    await within(fn());
    return { ok: true, ms: Math.round(performance.now() - start) };
  } catch {
    return { ok: false, ms: Math.round(performance.now() - start) };
  }
}

/** The client connects lazily: on the first probe after start-up, wait for it rather than report it down. */
async function pingWhenConnected(redis: NonNullable<ReturnType<typeof getRedis>>) {
  if (redis.status === "wait") await redis.connect().catch(() => {});
  if (redis.status === "connecting" || redis.status === "connect") {
    await new Promise<void>((resolve, reject) => {
      const done = (err?: Error) => {
        redis.off("ready", onReady).off("error", onError);
        if (err) reject(err);
        else resolve();
      };
      const onReady = () => done();
      const onError = (err: Error) => done(err);
      redis.once("ready", onReady).once("error", onError);
    });
  }
  return redis.ping();
}

export async function GET(request: Request) {
  await connection();
  const headers = { "Cache-Control": "no-store" };
  const base = { version: process.env.APP_VERSION ?? "dev", uptimeS: Math.round(process.uptime()) };
  if (!new URL(request.url).searchParams.has("ready")) {
    return NextResponse.json({ status: "ok", ...base }, { headers });
  }
  const redis = getRedis();
  const [database, cache] = await Promise.all([
    probe(() => getDb().execute(sql`SELECT 1`)),
    redis ? probe(() => pingWhenConnected(redis)) : Promise.resolve(null),
  ]);
  const ok = database.ok && (cache?.ok ?? true);
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", ...base, checks: { database, ...(cache ? { redis: cache } : {}) } },
    { status: ok ? 200 : 503, headers },
  );
}
