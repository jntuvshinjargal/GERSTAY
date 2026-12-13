import { log } from "@/server/log";
import { getRedis } from "@/server/redis";

/**
 * Fixed-window rate limiting shared by Better Auth (sign-in, sign-up,
 * password reset) and the app's own Server Actions and routes.
 *
 * With REDIS_URL the counters live in Redis, so limits hold across every
 * instance; the check and the increment are one atomic script. Without Redis,
 * or while it is unreachable, counters fall back to this process's memory:
 * limits still apply, per instance, instead of failing open.
 */
export type Rule = { window: number; max: number };
export type Verdict = { allowed: boolean; retryAfter: number | null };

const PREFIX = "gerstay:rl:";

// INCR the key, start its TTL on the first hit, return [count, ttl].
const SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]) end
return {n, ttl}`;

const memory = new Map<string, { count: number; resetAt: number }>();
let lastSweep = 0;

function consumeInMemory(key: string, rule: Rule, now = Date.now()): Verdict {
  if (now - lastSweep > 60_000) {
    for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
    lastSweep = now;
  }
  let entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + rule.window * 1000 };
    memory.set(key, entry);
  }
  entry.count += 1;
  if (entry.count <= rule.max) return { allowed: true, retryAfter: null };
  return { allowed: false, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
}

export async function consume(key: string, rule: Rule): Promise<Verdict> {
  const redis = getRedis();
  if (redis && redis.status === "ready") {
    try {
      const [count, ttl] = (await redis.eval(SCRIPT, 1, PREFIX + key, String(rule.window))) as [number, number];
      if (count <= rule.max) return { allowed: true, retryAfter: null };
      return { allowed: false, retryAfter: Math.max(1, ttl) };
    } catch (err) {
      log.warn("rate_limit.redis_failed", { err: err instanceof Error ? err.message : String(err) });
    }
  }
  return consumeInMemory(key, rule);
}

/** Limits for the app's own actions, per signed-in user (or client IP). */
export const limits = {
  hold: { window: 60, max: 10 },
  review: { window: 60, max: 10 },
  hostReviewAction: { window: 60, max: 30 },
  photoUpload: { window: 60, max: 60 },
  passwordReset: { window: 60 * 15, max: 3 },
} satisfies Record<string, Rule>;

/** True when `who` may do `action` now. */
export async function allow(action: keyof typeof limits, who: string): Promise<boolean> {
  const verdict = await consume(`${action}:${who}`, limits[action]);
  if (!verdict.allowed) log.warn("rate_limit.hit", { action });
  return verdict.allowed;
}

/** For tests: forget in-memory counters. */
export function resetMemoryLimits() {
  memory.clear();
}
