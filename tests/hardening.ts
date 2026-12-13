/**
 * Phase 8 unit tests: rate limiting (memory and Redis, atomic under
 * concurrency, falling back when Redis is down), log redaction, the
 * production start-up check and the security headers.
 *
 *   npm run test:hardening      (uses REDIS_URL from .env.local when set)
 */
import assert from "node:assert/strict";
import { config } from "dotenv";
import { checkProductionEnv } from "@/server/env-check";
import { sanitize } from "@/server/log";
import { contentSecurityPolicy, mediaRemotePatterns, securityHeaders } from "@/lib/security-headers";
import { keyFromUrl } from "@/server/storage";
import { objectUrl, s3Storage, signRequest, type S3Config } from "@/server/storage/s3";
import { SignatureV4 } from "@smithy/signature-v4";
import { Hash } from "@smithy/hash-node";

config({ path: ".env.local", quiet: true });
process.env.LOG_LEVEL = "error"; // keep the expected warnings quiet

const results: string[] = [];
async function test(name: string, fn: () => unknown | Promise<unknown>) {
  try {
    await fn();
    results.push(`PASS  ${name}`);
  } catch (e) {
    results.push(`FAIL  ${name}  — ${e instanceof Error ? e.message : e}`);
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const redisUrl = process.env.REDIS_URL;

  // ── Memory limiter (no Redis) ───────────────────────────────────
  delete process.env.REDIS_URL;
  let rl = await import("@/server/rate-limit");
  await test("memory: allows up to max, then refuses with a retry time", async () => {
    const key = `t-mem-${Date.now()}`;
    const verdicts = [];
    for (let i = 0; i < 6; i++) verdicts.push(await rl.consume(key, { window: 60, max: 5 }));
    assert.equal(verdicts.filter((v) => v.allowed).length, 5);
    assert.equal(verdicts[5].allowed, false);
    assert.ok((verdicts[5].retryAfter ?? 0) > 0 && (verdicts[5].retryAfter ?? 0) <= 60);
  });
  await test("memory: window resets", async () => {
    const key = `t-reset-${Date.now()}`;
    assert.ok((await rl.consume(key, { window: 1, max: 1 })).allowed);
    assert.equal((await rl.consume(key, { window: 1, max: 1 })).allowed, false);
    await sleep(1100);
    assert.ok((await rl.consume(key, { window: 1, max: 1 })).allowed);
  });
  await test("memory: keys are independent", async () => {
    const a = `t-a-${Date.now()}`;
    assert.ok((await rl.consume(a, { window: 60, max: 1 })).allowed);
    assert.ok((await rl.consume(`${a}-other`, { window: 60, max: 1 })).allowed);
  });
  await test("allow(): action limits per user", async () => {
    const who = `user-${Date.now()}`;
    let ok = 0;
    for (let i = 0; i < 4; i++) if (await rl.allow("passwordReset", who)) ok++;
    assert.equal(ok, rl.limits.passwordReset.max);
  });

  // ── Redis limiter ───────────────────────────────────────────────
  if (redisUrl) {
    process.env.REDIS_URL = redisUrl;
    (globalThis as { gerstayRedis?: unknown }).gerstayRedis = undefined;
    const { getRedis } = await import("@/server/redis");
    const redis = getRedis()!;
    const up = await new Promise<boolean>((resolve) => {
      if (redis.status === "ready") return resolve(true);
      const timer = setTimeout(() => resolve(false), 3000);
      redis.once("ready", () => (clearTimeout(timer), resolve(true)));
    });
    if (!up) throw new Error(`Redis at REDIS_URL is not reachable (start it, or unset REDIS_URL to skip these tests)`);
    rl = await import("@/server/rate-limit");
    rl.resetMemoryLimits();
    await test("redis: 50 concurrent requests, exactly max allowed", async () => {
      const key = `t-redis-${Date.now()}`;
      const verdicts = await Promise.all(Array.from({ length: 50 }, () => rl.consume(key, { window: 60, max: 10 })));
      assert.equal(verdicts.filter((v) => v.allowed).length, 10);
      assert.ok(verdicts.filter((v) => !v.allowed).every((v) => (v.retryAfter ?? 0) > 0));
    });
    await test("redis: counter lives in Redis with a TTL", async () => {
      const key = `t-ttl-${Date.now()}`;
      await rl.consume(key, { window: 30, max: 5 });
      const ttl = await redis.ttl(`gerstay:rl:${key}`);
      assert.ok(ttl > 0 && ttl <= 30, `ttl ${ttl}`);
      assert.equal(await redis.get(`gerstay:rl:${key}`), "1");
    });
    await test("redis: shared across instances (second client sees the count)", async () => {
      const key = `t-shared-${Date.now()}`;
      for (let i = 0; i < 3; i++) await rl.consume(key, { window: 60, max: 3 });
      rl.resetMemoryLimits(); // a fresh instance has no memory of its own
      assert.equal((await rl.consume(key, { window: 60, max: 3 })).allowed, false);
    });
    redis.disconnect();
    await test("redis down: falls back to memory limits (does not fail open)", async () => {
      const key = `t-down-${Date.now()}`;
      const verdicts = [];
      for (let i = 0; i < 4; i++) verdicts.push(await rl.consume(key, { window: 60, max: 3 }));
      assert.deepEqual(verdicts.map((v) => v.allowed), [true, true, true, false]);
    });
  } else {
    results.push("SKIP  redis tests (REDIS_URL not set)");
  }

  // ── Logging ─────────────────────────────────────────────────────
  await test("log: secrets and personal fields are redacted", () => {
    const out = sanitize({ user: { email: "a@b.mn", phone: "99112233", id: "u1" }, authorization: "Bearer x", password: "p", tag: "t" }) as Record<string, Record<string, unknown> | unknown>;
    assert.deepEqual(out, { user: { email: "[redacted]", phone: "[redacted]", id: "u1" }, authorization: "[redacted]", password: "[redacted]", tag: "t" });
  });
  await test("log: errors keep name, message and cause", () => {
    const out = sanitize(new Error("outer", { cause: new TypeError("inner") })) as { name: string; message: string; cause: { name: string } };
    assert.equal(out.name, "Error");
    assert.equal(out.message, "outer");
    assert.equal(out.cause.name, "TypeError");
  });

  // ── Production start-up check ───────────────────────────────────
  const good = { DATABASE_URL: "postgres://x", APP_URL: "https://gerstay.mn", AUTH_SECRET: "x".repeat(32), CRON_SECRET: "y".repeat(16) };
  await test("env: a complete config starts", () => assert.doesNotThrow(() => checkProductionEnv(good)));
  await test("env: missing or weak secrets stop the server", () => {
    assert.throws(() => checkProductionEnv({ ...good, AUTH_SECRET: "short" }), /AUTH_SECRET must be at least 32/);
    assert.throws(() => checkProductionEnv({ ...good, CRON_SECRET: undefined }), /CRON_SECRET is required/);
    assert.throws(() => checkProductionEnv({ ...good, APP_URL: "http://gerstay.mn" }), /https/);
    assert.doesNotThrow(() => checkProductionEnv({ ...good, APP_URL: "http://localhost:3000", ALLOW_HTTP_APP_URL: "1" }));
    assert.throws(() => checkProductionEnv({ ...good, MEDIA_DRIVER: "s3" }), /S3_BUCKET/);
  });

  // ── Security headers ────────────────────────────────────────────
  await test("headers: CSP locks down framing, objects and forms", () => {
    const csp = contentSecurityPolicy({ APP_URL: "https://gerstay.mn" });
    for (const d of ["default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "form-action 'self'", "base-uri 'self'", "upgrade-insecure-requests"]) {
      assert.ok(csp.includes(d), d);
    }
    assert.ok(!csp.includes("unsafe-eval"));
  });
  await test("headers: map and media hosts are allowed only when configured", () => {
    const bare = contentSecurityPolicy({});
    assert.ok(!bare.includes("maptiler"));
    const csp = contentSecurityPolicy({ NEXT_PUBLIC_MAPTILER_KEY: "k", MEDIA_PUBLIC_URL: "https://media.gerstay.mn/photos" });
    assert.match(csp, /connect-src 'self' https:\/\/api\.maptiler\.com/);
    assert.match(csp, /img-src [^;]*https:\/\/media\.gerstay\.mn/);
  });
  await test("headers: HSTS only for https sites; dev allows eval for Fast Refresh", () => {
    assert.ok(securityHeaders({ APP_URL: "https://gerstay.mn" }).some((h) => h.key === "Strict-Transport-Security"));
    assert.ok(!securityHeaders({ APP_URL: "http://localhost:3000" }).some((h) => h.key === "Strict-Transport-Security"));
    assert.ok(contentSecurityPolicy({}, true).includes("'unsafe-eval'"));
  });

  // ── S3 media driver ─────────────────────────────────────────────
  const s3: S3Config = { endpoint: "http://127.0.0.1:4030", region: "auto", bucket: "gerstay-media", accessKeyId: "AKIDEXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY", publicUrl: "https://media.gerstay.mn" };
  await test("s3: signature matches the AWS SDK signer exactly", async () => {
    const now = new Date("2026-12-13T08:30:00Z");
    for (const [method, body, headers] of [
      ["PUT", Buffer.from("hello photo"), { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" }],
      ["GET", Buffer.alloc(0), {}],
      ["DELETE", Buffer.alloc(0), {}],
    ] as const) {
      for (const cfg of [s3, { ...s3, endpoint: undefined, region: "ap-northeast-2" }]) {
        const url = objectUrl(cfg, "properties/0d9c/abc-123.webp");
        const ours = signRequest(cfg, method, url, { ...headers }, body, now);
        const signer = new SignatureV4({ service: "s3", region: cfg.region, credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey }, sha256: Hash.bind(null, "sha256"), uriEscapePath: false, applyChecksum: true });
        const ref = await signer.sign(
          { method, protocol: url.protocol, hostname: url.hostname, port: url.port ? Number(url.port) : undefined, path: url.pathname, query: {}, headers: { ...headers, host: url.host, "x-amz-content-sha256": ours["x-amz-content-sha256"] }, body },
          { signingDate: now },
        );
        const sig = (h: string) => h.match(/Signature=([0-9a-f]+)/)![1];
        assert.equal(sig(ours.authorization), sig(String(ref.headers.authorization)), `${method} ${url.host}`);
      }
    }
  });
  await test("s3: keys are URL-encoded; AWS uses virtual-hosted URLs", () => {
    assert.equal(objectUrl(s3, "properties/a/b-1.webp").href, "http://127.0.0.1:4030/gerstay-media/properties/a/b-1.webp");
    assert.equal(objectUrl({ ...s3, endpoint: undefined, region: "us-east-1" }, "p/x.webp").href, "https://gerstay-media.s3.us-east-1.amazonaws.com/p/x.webp");
  });
  await test("s3: put, get, delete round trip against an S3 stand-in", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS fixture
    const fixture = await require("./e2e/fixtures/s3.cjs").start(4030);
    try {
      const store = s3Storage(s3);
      const key = "properties/0d9c4a/f00d-1.webp";
      await store.put(key, Buffer.from("webp-bytes"), "image/webp");
      assert.equal(fixture.objects.get(`/gerstay-media/${key}`).type, "image/webp");
      assert.equal(fixture.log[0].headers["cache-control"], "public, max-age=31536000, immutable");
      assert.equal((await store.get(key))?.toString(), "webp-bytes");
      await store.delete(key);
      assert.equal(await store.get(key), null);
      assert.equal(store.publicUrl(key), `https://media.gerstay.mn/${key}`);
    } finally {
      fixture.close();
    }
  });
  await test("s3: public URLs map back to keys; foreign URLs don't", () => {
    assert.equal(keyFromUrl("https://media.gerstay.mn/properties/a/b-1.webp", "https://media.gerstay.mn"), "properties/a/b-1.webp");
    assert.equal(keyFromUrl("/media/properties/a/b-1.webp", undefined), "properties/a/b-1.webp");
    assert.equal(keyFromUrl("https://evil.example/properties/a/b-1.webp", "https://media.gerstay.mn"), null);
    assert.equal(keyFromUrl("https://media.gerstay.mn/../etc/passwd", "https://media.gerstay.mn"), null);
    assert.equal(mediaRemotePatterns("https://media.gerstay.mn/")[0].href, "https://media.gerstay.mn/**");
  });

  console.log(results.join("\n"));
  const failed = results.filter((r) => r.startsWith("FAIL")).length;
  console.log(`\n${results.length - failed - results.filter((r) => r.startsWith("SKIP")).length}/${results.length - results.filter((r) => r.startsWith("SKIP")).length} passed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
