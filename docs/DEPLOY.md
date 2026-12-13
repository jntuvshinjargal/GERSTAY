# Deploying GERSTAY

This guide covers running GERSTAY in production: the Docker image, the
single-server Compose stack, configuration, payments, email, photos, scheduled
jobs, monitoring and backups.

## What you need

| Piece | Notes |
|---|---|
| PostgreSQL 16 with PostGIS 3 | Managed (e.g. a cloud Postgres with the `postgis` extension) or the `db` service in `docker-compose.prod.yml`. |
| Redis 7 | Recommended. Shares rate-limit counters between server processes. Without it each process counts on its own, so limits are looser. |
| A TLS reverse proxy | Caddy, nginx or a cloud load balancer in front of port 3000. `APP_URL` must be `https://`. |
| Node.js 22 | Only if you run without Docker. |
| Optional | A Resend account (email), Stripe and/or QPay merchant accounts, an S3-compatible bucket (photos), a MapTiler key (map tiles). |

## Quick start: one server with Docker Compose

```bash
git clone https://github.com/jntuvshinjargal/gerstay.git && cd gerstay
cp .env.example .env.production
```

Edit `.env.production`. At minimum, set these:

```bash
APP_URL=https://gerstay.example
AUTH_SECRET=...          # openssl rand -base64 32
CRON_SECRET=...          # openssl rand -hex 24
POSTGRES_PASSWORD=...    # openssl rand -hex 24
```

Then build and start:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Compose starts the services in this order:

1. `db` (PostGIS) and `redis` start.
2. `migrate` applies the SQL migrations in `drizzle/`, then exits.
3. `app` starts. Its health check calls `GET /api/health`.
4. `cron` starts and calls the bookings job every five minutes.

The app listens on `127.0.0.1:3000`. Point your proxy at it. A minimal Caddyfile:

```
gerstay.example {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000 {
    header_up X-Real-IP {remote_host}
  }
}
```

With that proxy, set `CLIENT_IP_HEADER=x-real-ip`. The sign-in and
password-reset limits are per IP, so the app must read the address from a
header the proxy overwrites. A client can forge `X-Forwarded-For`. Behind
Cloudflare, use `cf-connecting-ip`.

**Never run `npm run db:seed` against production.** It empties every table to
load demo data, and refuses to run when `NODE_ENV=production`.

The first admin account: sign up normally, then promote it in SQL:

```sql
UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
```

### Upgrading

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

`migrate` runs again before the new `app` container starts, while the old
one is still serving. Keep migrations backward compatible (add a column in one
release, start relying on it in the next) so the old version keeps working
until it is replaced.

## Running without Docker

```bash
npm ci
npm run db:migrate
NEXT_OUTPUT=standalone npm run build
cp -r .next/static .next/standalone/.next/static && cp -r public .next/standalone/public
cd .next/standalone && NODE_ENV=production PORT=3000 node server.js
```

The standalone server does not read `.env` files: pass the environment from
your process manager (a systemd unit's `EnvironmentFile=`, for example). A plain
`npm run build && npm start` also works.

## Configuration

`.env.example` documents every variable. The server checks its configuration
at start-up. It **refuses to start** in production when a required value is
missing. It logs a `config.missing` warning for each optional feature that is
off.

### Required

| Variable | |
|---|---|
| `DATABASE_URL` | `postgres://user:password@host:5432/db` |
| `APP_URL` | Public origin, `https://...`, no trailing slash. **Also needed at build time.** |
| `AUTH_SECRET` | 32+ random characters. Changing it signs everyone out. |
| `CRON_SECRET` | 16+ random characters, sent by the cron caller. |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `MEDIA_PUBLIC_URL` | Only with `MEDIA_DRIVER=s3`. |

### Read at build time

These are compiled into the client bundle, the security headers or the
prerendered pages. Change them, then rebuild the image. In Compose they are
build arguments taken from `.env.production`.

`APP_URL`, `MEDIA_DRIVER`, `MEDIA_PUBLIC_URL`, `CSP_MAP_HOSTS`,
`NEXT_PUBLIC_MAPTILER_KEY`, `NEXT_PUBLIC_MAP_STYLE`, `APP_VERSION`.

### Optional features

| Feature | Variables | Without it |
|---|---|---|
| Shared rate limits | `REDIS_URL` | Per-process counters. |
| Email | `RESEND_API_KEY`, `EMAIL_FROM` | Emails are not sent. |
| Email confirmation before sign-in | `REQUIRE_EMAIL_VERIFICATION=1` | Accounts work at once and see a "confirm your email" banner. |
| Google sign-in | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Email and password only. |
| Card payments | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe is hidden at checkout. |
| QPay | `QPAY_BASE_URL`, `QPAY_CLIENT_ID`, `QPAY_CLIENT_SECRET`, `QPAY_INVOICE_CODE` | QPay is hidden at checkout. |
| Map tiles | `NEXT_PUBLIC_MAPTILER_KEY` or `NEXT_PUBLIC_MAP_STYLE` (+ `CSP_MAP_HOSTS`) | A built-in outline map of Mongolia. |
| Commercial weather | `OPEN_METEO_API_KEY` | Open-Meteo's free tier, which is for non-commercial use. |
| Real client IPs | `CLIENT_IP_HEADER` | Reads `x-forwarded-for`. |
| Logs | `LOG_FORMAT`, `LOG_LEVEL` | JSON lines at `info` in production. |

## Payments

**Stripe.** In the dashboard, add a webhook endpoint
`{APP_URL}/api/payments/stripe/webhook` for these events:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`

Put its signing secret in `STRIPE_WEBHOOK_SECRET`. Use live keys (`sk_live_...`)
only after a test-mode booking works end to end.

**QPay.** Set `QPAY_BASE_URL=https://merchant.qpay.mn` with your merchant
credentials and invoice code. Each invoice carries its own callback URL
(`{APP_URL}/api/payments/qpay/callback`), so there is nothing to register.

A booking is never marked paid from a webhook or callback body alone. The
server asks the provider for the payment's status first.

## Email

GERSTAY sends through [Resend](https://resend.com). The emails cover
confirmations, host notices, cancellations, review requests, password reset
and address confirmation, in the recipient's language.

1. Verify your sending domain in Resend: add the SPF and DKIM records it shows.
2. Set `EMAIL_FROM` to an address on that domain, e.g. `GERSTAY <bookings@gerstay.example>`.

To keep emails as files instead of sending them (a staging server, for
example), set `EMAIL_OUTBOX_DIR` and leave `RESEND_API_KEY` empty.

## Photos

- **`MEDIA_DRIVER=local`** (default): uploads go to `MEDIA_DIR` (`/app/storage`
  in the image, a named volume in Compose) and are served from `/media/*`.
  Back the volume up (see Backups below). This only works with one app server.
- **`MEDIA_DRIVER=s3`**: any S3-compatible bucket.
  - **Cloudflare R2:** `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `S3_REGION=auto`.
  - **AWS:** leave `S3_ENDPOINT` empty and set `S3_REGION`.
  - Make the bucket publicly readable through a domain or CDN, and set
    `MEDIA_PUBLIC_URL` to it (e.g. `https://media.gerstay.example`).
  - The server uploads with a scoped key: give it read, write and delete on
    that bucket only.
  - Use this driver for more than one app server.

## Scheduled jobs

`GET /api/cron/bookings` with `Authorization: Bearer $CRON_SECRET` does two things:

- Releases payment holds that lapsed.
- Marks finished stays as completed, which sends the review requests.

Call it every five minutes. The Compose `cron` service does this. Elsewhere, use:

- **Vercel Cron**: it sends the header itself.
- **A systemd timer, or crontab:**
  ```
  */5 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://gerstay.example/api/cron/bookings
  ```

The job is safe to run twice. It answers `{"expired":n,"completed":n}`.

## Monitoring

**Health endpoints.** Neither reveals configuration, and both send `Cache-Control: no-store`.

- `GET /api/health` is the liveness check: it returns 200 while the process
  answers. Use it for container health checks.
- `GET /api/health?ready=1` is the readiness check: it pings the database and
  Redis, each with a 2-second limit, and returns 503 with `"status":"degraded"`
  if either fails. Point load balancers and uptime monitors here.

**Logs.** In production the server writes one JSON object per line, with
`time`, `level` and `event` plus fields:

```json
{"time":"…","level":"error","event":"request.error","digest":"821212730","method":"GET","path":"/mn/stays/…","route":"/[locale]/stays/[slug]","err":{…}}
```

The logger replaces anything that looks like a password, token, cookie, email
address, phone number or card number with `[redacted]`. Visitor coordinates are
never logged. Ship stdout to your log service (Loki, CloudWatch, Better Stack,
Datadog). Alert on these events:

| Event | Meaning |
|---|---|
| `request.error` | A page or route threw. The error page shows visitors the same `digest` as a reference code, so a support request can be matched to its log line. |
| `payment.check_failed`, `payment.create_failed` | The payment provider is failing. |
| `refund.manual_needed`, `refund.failed` | A cancelled booking needs a refund by hand. |
| `email.failed` | Resend refused or timed out. |
| `redis.unavailable` | Rate limits fell back to per-process counters (`redis.recovered` when it is back). |
| `rate_limit.hit` | Someone hit a limit; a burst may be abuse. |
| `weather.unavailable`, `featured_stays.unavailable`, `sitemap.stays_failed` | A dependency failed; the page fell back gracefully. |

## Backups

**Database.** Take a nightly logical dump and keep at least 14 days:

```bash
docker compose -f docker-compose.prod.yml exec -T db \
  pg_dump -U gerstay -Fc gerstay > "backup/gerstay-$(date +%F).dump"
```

Restore into an empty database:

```bash
docker compose -f docker-compose.prod.yml exec -T db \
  pg_restore -U gerstay -d gerstay --clean --if-exists < backup/gerstay-2026-01-31.dump
```

A managed Postgres with point-in-time recovery is better still. Test a
restore at least once before launch.

**Photos.** With the local driver, archive the `media` volume:

The volume is named after the Compose project (the folder name by default;
see `docker volume ls`):

```bash
docker run --rm -v gerstay_media:/data -v "$PWD/backup":/backup alpine \
  tar czf /backup/media-$(date +%F).tgz -C /data .
```

With S3/R2, enable bucket versioning or replication.

Redis holds only rate-limit counters: nothing to back up.

## Security checklist

These are already done in the code:

- Security headers on every response: CSP, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`.
- HSTS is sent when `APP_URL` is https.
- Rate limits on:
  - sign-in and sign-up
  - password reset: per IP, and 3 emails per account per 15 minutes
  - holds, reviews, review actions and photo uploads
- Password reset links expire after one hour and sign out every session.
- Role checks on every dashboard page and Server Action.

Before launch:

- [ ] `APP_URL` is https and the proxy redirects http to https.
- [ ] `AUTH_SECRET`, `CRON_SECRET` and the database password are long and random, and stored only in `.env.production` or your secret manager.
- [ ] `CLIENT_IP_HEADER` names a header your proxy overwrites.
- [ ] Postgres and Redis are not reachable from the internet. The Compose stack publishes neither.
- [ ] Stripe and QPay use live credentials, and a test booking succeeded.
- [ ] The Resend domain is verified, and a password-reset email arrives.
- [ ] Backups run, and a restore was tested.
- [ ] An uptime monitor watches `/api/health?ready=1`.
- [ ] Consider `REQUIRE_EMAIL_VERIFICATION=1` once email delivery is proven.

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request:

- **check**: lint, type check, translation keys.
- **db-tests**: migrations, the hardening unit tests (Redis rate limiter,
  redaction, start-up checks, security headers, S3 signing), and the booking
  and review database tests against PostGIS and Redis.
- **e2e**: a production build, then every browser suite against it with the
  payment and weather stand-ins.
  - Suites: hardening, reviews, booking, listings, discovery, explore, auth
    smoke, accessibility.
  - Run locally with `npm run test:e2e:all`.
- **image**: builds the Docker image (not pushed).
