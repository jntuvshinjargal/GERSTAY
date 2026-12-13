import { log } from "@/server/log";

/** Fails fast on a production server that is missing essential configuration. */
export function checkProductionEnv(env: Record<string, string | undefined> = process.env): void {
  const problems: string[] = [];
  const need = (key: string, ok = Boolean(env[key]), why = "is required") => {
    if (!ok) problems.push(`${key} ${why}`);
  };
  need("DATABASE_URL");
  need("APP_URL");
  need("APP_URL", !env.APP_URL || /^https:\/\//.test(env.APP_URL) || env.ALLOW_HTTP_APP_URL === "1", "must be an https:// URL (set ALLOW_HTTP_APP_URL=1 for a local test server)");
  need("AUTH_SECRET");
  need("AUTH_SECRET", !env.AUTH_SECRET || env.AUTH_SECRET.length >= 32, "must be at least 32 characters");
  need("CRON_SECRET");
  need("CRON_SECRET", !env.CRON_SECRET || env.CRON_SECRET.length >= 16, "must be at least 16 characters");
  if (env.MEDIA_DRIVER === "s3") for (const k of ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "MEDIA_PUBLIC_URL"]) need(k);

  const optional: [string, boolean, string][] = [
    ["REDIS_URL", Boolean(env.REDIS_URL), "rate limits are per instance"],
    [
      "RESEND_API_KEY",
      Boolean(env.RESEND_API_KEY),
      env.EMAIL_OUTBOX_DIR ? "emails are written to EMAIL_OUTBOX_DIR, not sent" : "emails are not sent",
    ],
    ["payments", Boolean((env.QPAY_CLIENT_ID && env.QPAY_CLIENT_SECRET) || env.STRIPE_SECRET_KEY), "no payment provider is configured"],
    ["STRIPE_WEBHOOK_SECRET", !env.STRIPE_SECRET_KEY || Boolean(env.STRIPE_WEBHOOK_SECRET), "Stripe payments are confirmed by polling only"],
    ["MEDIA_DRIVER", env.MEDIA_DRIVER === "s3", "photos are stored on this server's disk"],
  ];
  for (const [key, ok, effect] of optional) if (!ok) log.warn("config.missing", { key, effect });

  if (problems.length) {
    log.error("config.invalid", { problems });
    throw new Error(`GERSTAY cannot start: ${problems.join("; ")}.`);
  }
  log.info("config.ok", { version: env.APP_VERSION ?? "dev" });
}
