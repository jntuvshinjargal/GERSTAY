# GERSTAY

Book ger camps, lodges and hotels in Mongolia, then explore scenic spots and weather near you. The app is available in **English, Монгол and 中文**, with light and dark themes.

The design (architecture, schema, APIs, roadmap) is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Running it in production (Docker image, configuration, payments, email, backups, monitoring) is in [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Status

| Phase | Scope | State |
|---|---|---|
| 1. Foundation | Next.js scaffold, twilight design tokens, dark mode, EN/MN/ZH routing, layout shell, landing page, PostGIS schema, migrations, seed | ✅ done |
| 2. Auth and roles | Better Auth (email/password, optional Google), traveller and host sign-up, host upgrade, role guards, traveller/host/admin dashboards | ✅ done |
| 3. Owner listings | Listing wizard, per-language content, photo upload, room types, availability & rate calendar, submit → admin review, host verification | ✅ done |
| 4. Discovery | Search (place names in 3 languages, dates, guests, price, type, rating, amenities, map area, near me), MapLibre map/list view, stay page with live room quotes, reviews, nearby spots, favorites | ✅ done |
| 5. Geo, spots, weather | Explore page (near me via browser location, featured places, provinces, radius), nearby stays and scenic spots, 24-hour and 7-day Open-Meteo forecasts on explore and stay pages, OpenStreetMap spot importer | ✅ done |
| 6. Booking and payments | Reserve → 15-minute hold → pay by QPay (QR and bank-app links) or Stripe Checkout (cards, Alipay, WeChat Pay); signed webhooks and polling; late-payment handling; confirmation and cancellation emails in the guest's and host's languages; guest cancellation with policy refunds, host cancellation with full refunds; trip and host booking pages | ✅ done |
| 7. Post-stay | Reviews within 30 days of check-out (overall and sub-ratings), contact details held for moderation, public host replies, host reports, no-shows, review emails in 3 languages, host KPIs (revenue by month, occupancy, average rate, cancellation and reply rates), platform KPIs and the admin moderation queue | ✅ done |
| 8. Hardening | Security headers and CSP, Redis-backed rate limits, password reset and email confirmation in 3 languages, structured logs with redaction, health checks, error pages, S3/R2 photo storage, sitemap, robots and hreflang, social cards, WCAG 2.1 AA audit (axe) and fixes, Lighthouse pass, Docker image, production Compose stack, CI | ✅ done |

A few pages that are not written yet (About, Help, Privacy and some dashboard sections) show a localized "Coming soon" page, so no link dead-ends. They are kept out of search engines.

## Quick start

Requires Node.js 20.9+ and Docker (or your own PostgreSQL 16 with PostGIS 3).

```bash
npm install
cp .env.example .env.local
docker compose up -d          # PostGIS on :5433, Redis on :6380
npm run db:migrate            # creates extensions + tables
npm run db:seed               # demo properties, spots, reviews (truncates app tables)
npm run dev                   # http://localhost:3000 → redirects to /en, /mn or /zh
```

Set `AUTH_SECRET` in `.env.local` first (`openssl rand -base64 32`). Google sign-in appears only when `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set; the redirect URI is `{APP_URL}/api/auth/callback/google`.

### Demo accounts (after `npm run db:seed`, password `gerstay-demo`)

| Email | Role | Lands on |
|---|---|---|
| `traveller@example.com` | Traveller with past stays and reviews | `/tourist` |
| `bat.host@example.com` | Verified host with 4 listings (emails in Mongolian) | `/owner` |
| `oyunaa.host@example.com` | Verified host with 4 listings | `/owner` |
| `wei.traveller@example.com` | Traveller who reads Chinese | `/tourist` |
| `admin@example.com` | Admin | `/admin` |

### Trying payments without accounts

QPay and Stripe need merchant keys. To try the whole booking flow locally without them, run the payment sandbox, which imitates both (a fake bank app and a fake Stripe checkout page, signed webhooks included):

```bash
npm run payments:sandbox      # terminal 1: http://127.0.0.1:4020
npm run dev:payments          # terminal 2: the app, pointed at the sandbox (tests/e2e/sandbox.env)
```

Book a stay as `traveller@example.com`, pick QPay and open *Sandbox bank (test)*, or pick card and press *Pay*. Emails land in `storage/outbox/` as JSON.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js dev server, production build, production server |
| `npm run check` | ESLint + TypeScript + translation key parity |
| `npm run i18n:check` | Fails if any key is missing from `messages/{en,mn,zh}.json` |
| `npm run db:generate` | Generate a SQL migration from schema changes (`src/server/db/schema`) |
| `npm run db:migrate` | Apply migrations in `drizzle/` |
| `npm run db:seed` | Reset and seed demo data (refuses to run with `NODE_ENV=production`) |
| `npm run db:studio` | Browse the database with Drizzle Studio |
| `npm run test:smoke` | Browser test of auth, role guards and dashboards (running server, fresh seed) |
| `npm run test:listings` | Browser test of the listing editor, photo upload hardening and admin approval |
| `npm run test:discovery` | Browser test of search, filters, the map, stay pages, favorites and host previews |
| `npm run start:test` | Production server wired to the local stand-ins: Open-Meteo (port 4010) and the payment sandbox (port 4020, `tests/e2e/sandbox.env`) |
| `npm run payments:sandbox` | Local QPay + Stripe imitation on port 4020 (`tests/e2e/fixtures/payments.cjs`) |
| `npm run dev:payments` | Dev server pointed at the payment sandbox |
| `npm run test:booking` | Browser test of reserving, holds, QPay and Stripe payments, emails, cancellations and refunds, expiry and host bookings (run against `start:test`) |
| `npm run test:holds` | Database test of holds under concurrency, expiry, late payments, confirmation races and refund maths |
| `npm run test:reviews` | Database test of review eligibility and windows, moderation, replies, reports, no-shows and the rating cache under concurrency |
| `npm run test:e2e:reviews` | Browser test of writing, replying to, reporting and moderating reviews, no-shows, review emails and the KPI dashboards (run against `start:test`) |
| `npm run test:explore` | Browser test of the explore page, geolocation, nearby stays and spots, and weather cards (run against `start:test`) |
| `npm run test:hardening` | Unit tests for the rate limiter (Redis and memory), log redaction, start-up config checks, security headers and the S3 driver's signatures (needs Redis on `REDIS_URL`) |
| `npm run test:e2e:hardening` | Browser test of security headers and CSP, health checks, robots and sitemap, page metadata, email confirmation, password reset and reset rate limits (run against `start:test`) |
| `npm run test:a11y` | axe-core WCAG 2.1 A/AA audit of public pages and all three dashboards, in 3 languages, light, dark and phone size, plus a keyboard check (run against `start:test`) |
| `npm run test:e2e:all` | Every browser and database suite in order, reseeding and pausing for the login limit between them (`SUITES="smoke a11y"` to pick) |
| `npm run spots:fetch` | Download named scenic spots in Mongolia from OpenStreetMap (Overpass) into `scripts/data/osm-spots.json`; `db:seed` imports them |

## Project layout

```
messages/               UI strings: en.json, mn.json, zh.json
drizzle/                SQL migrations (0000 = PostGIS/pg_trgm extensions)
scripts/                migrate, seed, translation checker, OSM spot importer (osm-spots.ts)
src/app/[locale]/       all pages, under a locale root layout
src/components/         ui/, layout/ (header, theme + language switchers), home/, property/
src/i18n/               routing, request config, localized navigation helpers
src/lib/                utils, aimag (province) codes
src/server/db/          Drizzle client (lazy) + schema
src/server/auth/        Better Auth config + session helpers (getCurrentUser, requireRole)
src/server/actions/     Server Actions (each re-checks the session)
src/server/queries/     read models used by pages
src/server/storage/     media storage drivers: local disk, or S3/R2 (s3.ts, SigV4 signing)
src/lib/listing/        listing zod schemas, slugs, season and date helpers (shared by forms and actions)
src/components/listing/ the owner listing editor (details, content, photos, rooms, calendar)
src/lib/search/         search URL parsing (params.ts) and place-name matching (places.ts)
src/components/search/  search page client pieces (form, filters, map, list/map toggle)
src/components/stay/    stay page pieces (gallery, favorite button, map)
src/components/map/     shared MapLibre setup (themes, offline style)
src/lib/explore/        explore URL parsing (near, spot, aimag, radius)
src/lib/weather/        WMO weather codes → conditions
src/server/weather/     Open-Meteo client with per-point caching
src/components/explore/ locate button, explore map, spot icons
src/components/weather/ weather card (server component)
src/lib/booking/        cancellation policies and refund maths (pure)
src/server/booking/     holds, inventory counters, confirm, expire, cancel (core.ts, no Next imports)
src/server/payments/    QPay v2 and Stripe Checkout providers, payment/refund service, callback tokens
src/server/email/       email sender (Resend or outbox files) and booking emails
src/components/booking/ reserve form, booking summary, checkout panel, cancel button
src/app/api/            payment webhooks (stripe/webhook, qpay/callback), cron/bookings, health
src/server/log.ts       structured logger (JSON in production, secrets and contact details redacted)
src/server/rate-limit.ts fixed-window limits in Redis, with an in-memory fallback
src/lib/security-headers.ts  CSP and the other response headers (used by next.config.ts)
src/instrumentation.ts  start-up config check and logging of request errors
public/geo/             offline map data: Mongolia outline, lakes and rivers (Natural Earth)
tests/e2e/              Playwright scripts (auth smoke, listing flow, discovery, explore, booking); fixtures/ holds the Open-Meteo and payment stand-ins
tests/holds.ts          booking core test against the database (concurrency, expiry, refunds)
tests/hardening.ts      unit tests for rate limits, redaction, config checks, headers, S3 signing
Dockerfile, docker-compose.prod.yml, .github/workflows/ci.yml   production image, stack and CI
src/proxy.ts            locale detection and redirects (Next 16's name for middleware)
```

## Notes for contributors

- **Design tokens** are CSS variables in `src/app/globals.css` (`:root` for light, `.dark` for dark), exposed to Tailwind as `bg-primary`, `text-muted`, `bg-twilight` and so on. Use tokens, not raw hex values, in components.
- **Translations.** Add every new string to all three files. The CI check catches missing keys. Listing content (names, descriptions) lives in `*_translations` tables and falls back to English.
- **Money** is stored in whole tögrög (MNT) and formatted with `Intl` for display.
- **Format on the server.** Browsers ship uneven `Intl` data (the bundled Chromium has no Mongolian and falls back to English), so client components receive dates, month names and prices as preformatted strings. Formatting them in a client component causes hydration mismatches on `/mn`.
- **Seasons.** A night is bookable when `gerstay_in_season(date, start, end)` is true (season may wrap New Year) and `inventory_days.is_closed` is false. Off-season nights are not stored as closed, so changing a season needs no inventory rewrite.
- **Photos** are uploaded through `POST /api/owner/properties/[id]/photos` (Server Actions cap bodies at 1 MB). Every image is re-encoded to WebP (max 2000 px) with sharp, which strips EXIF/GPS. Local files live in `./storage` (gitignored).
- **Geo columns** are `geometry(Point, 4326)`. drizzle-kit drops the SRID when generating SQL, so check new migrations for `geometry(Point, 4326)`.
- **Auth checks:** call `requireRole()` in every dashboard page and `getCurrentUser()` in every Server Action. The proxy's cookie check is only a fast redirect, not a security boundary.
- **drizzle-kit** asks an interactive rename question when a table loses one column and gains another. Without a terminal it fails, so split the change into two `db:generate` runs (drop first, then add).
- **Maps** use MapLibre GL. Set `NEXT_PUBLIC_MAPTILER_KEY` (or any style URL in `NEXT_PUBLIC_MAP_STYLE`) for street-level tiles. Without either, maps fall back to a self-hosted outline of Mongolia with lakes and rivers, which needs no key or network. Map components load on the client only (`next/dynamic` with `ssr: false`) and show a fallback when WebGL is missing.
- **Search** reads everything from the URL (`src/lib/search/params.ts`), so results are shareable and the back button works. Free text matches aimag names and regions in all three languages (`places.ts`), plus soum, town and listing text through accent-insensitive `gerstay_fold()` (migration 0005, `unaccent`).
- **Cache Components** is on, so request-time data (such as DB reads) goes inside `<Suspense>` after `await connection()`. See `src/components/home/featured-stays.tsx`.
- **Location privacy.** The browser's position is rounded to 2 decimals (about 1 km) before it goes into the URL (`/explore?near=lat,lng`), and forecasts are requested for rounded points only. Nothing about a visitor's location is stored or logged. When location is refused or unavailable, the page offers featured places and a province picker instead.
- **Weather** comes from Open-Meteo (`src/server/weather`). Forecasts are cached per rounded point with `"use cache"` for 30 minutes; failures are cached for a minute and the card says the forecast is unavailable, without breaking the page. Set `OPEN_METEO_API_KEY` for the commercial endpoint. Tests point `OPEN_METEO_URL` at `tests/e2e/fixtures/open-meteo.cjs` so they never call the real API.
- **Scenic spots** are curated in `scripts/seed-data.ts`, plus optional OpenStreetMap features (`npm run spots:fetch`, ODbL, credited on the explore page). The importer skips OSM features that duplicate a curated spot nearby. Behind a proxy, Node's `fetch` needs `NODE_USE_ENV_PROXY=1`.
- **Holds and inventory.** Reserving takes a 15-minute hold: `inventory_days.units_held` goes up for each night under `SELECT … FOR UPDATE` (rows locked in date order, missing rows inserted first), and a CHECK keeps `units_held + units_booked <= units_total`. Payment moves the units to `units_booked`; expiry or cancellation gives them back. Do every change through `src/server/booking/core.ts` so the counters stay right (`npm run test:holds` checks them).
- **Payments are confirmed by asking the provider.** Webhooks, QPay callbacks and the checkout page's polling all call `syncPayment()`, which checks with QPay (`/v2/payment/check`) or Stripe (retrieve the session) before confirming. A payment that arrives after its hold lapsed re-takes the room if it is still free, and is refunded in full if not. Stripe charges MNT; QPay refunds are full only, so partial QPay refunds are flagged for the team to send by hand.
- **Hosts see paid bookings only.** Unpaid and lapsed holds stay out of the host's lists, pages and emails.
- **Scheduled job.** Call `GET /api/cron/bookings` with `Authorization: Bearer $CRON_SECRET` every few minutes to release lapsed holds and mark finished stays completed. Every new hold releases lapsed ones first, so a missed run never blocks a booking; search may show the room as taken until the next run.
- **Emails** go through Resend when `RESEND_API_KEY` is set and are written to `storage/outbox/` otherwise. Guests get them in the booking's language and hosts in their own; sending never fails a request.
- **Logging.** Use `log.info/warn/error(event, fields)` from `src/server/log.ts` on the server, not `console`. Event names are dotted (`payment.check_failed`); keys that look like secrets or contact details are redacted. Request errors are logged with the same digest the error page shows.
- **Rate limits.** Better Auth's own limits (sign-in, sign-up, reset) and the app's (`allow()` in `src/server/rate-limit.ts`: holds, reviews, review actions, photo uploads, reset emails per account) share Redis when `REDIS_URL` is set. Without Redis, or while it is down, each process counts in memory: limits never fail open.
- **Security headers** come from `src/lib/security-headers.ts`. A new third-party host (tiles, fonts, analytics) must be added to the CSP there, or with `CSP_MAP_HOSTS`, or the browser blocks it; `npm run test:e2e:hardening` fails on any CSP violation.
- **Accessibility.** `npm run test:a11y` must stay green. Give icon-only controls a label, keep visible text inside accessible names (WCAG 2.5.3: put an `sr-only` label in the content rather than an `aria-label` that drops the visible text), and use `text-secondary-ink`, not `text-secondary`, for small lavender text.
- **Maps load late.** Map components are wrapped in `deferUntilVisible()` (`src/components/map/defer-until-visible.tsx`), so MapLibre (~1 MB) downloads only when a map is about to scroll into view; a map in a hidden pane never loads.

