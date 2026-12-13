import { Redis } from "ioredis";
import { log } from "@/server/log";

/**
 * The shared Redis connection, or null when REDIS_URL is not set (one
 * instance, development, tests): callers then fall back to memory.
 * Commands fail fast while Redis is unreachable instead of queueing, so a
 * Redis outage degrades rate limits rather than hanging requests.
 */
const globalForRedis = globalThis as unknown as { gerstayRedis?: Redis | null };

export function getRedis(): Redis | null {
  if (globalForRedis.gerstayRedis !== undefined) return globalForRedis.gerstayRedis;
  const url = process.env.REDIS_URL;
  if (!url) return (globalForRedis.gerstayRedis = null);
  const client = new Redis(url, {
    lazyConnect: false,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: (times) => Math.min(times * 500, 5000),
  });
  let down = false;
  client.on("error", (err) => {
    if (!down) log.warn("redis.unavailable", { err: err.message });
    down = true;
  });
  client.on("ready", () => {
    if (down) log.info("redis.recovered");
    down = false;
  });
  return (globalForRedis.gerstayRedis = client);
}
