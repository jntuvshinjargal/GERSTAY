# GERSTAY

Book ger camps, lodges and hotels in Mongolia, then explore scenic spots and weather near you. The app is available in **English, Монгол and 中文**, with light and dark themes.

The design (architecture, schema, APIs, roadmap) is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Status

| Phase | Scope | State |
|---|---|---|
| 1. Foundation | Next.js scaffold, twilight design tokens, dark mode, EN/MN/ZH routing, layout shell, landing page, PostGIS schema, migrations, seed | ✅ done |
| 2. Auth and roles | Better Auth (email/password, optional Google), traveller and host sign-up, host upgrade, role guards, traveller/host/admin dashboards | ✅ done |
| 3. Owner listings | Listing wizard, per-language content, photo upload, room types, availability & rate calendar, submit → admin review, host verification | ✅ done |
| 4. Discovery | Search (place names in 3 languages, dates, guests, price, type, rating, amenities, map area, near me), MapLibre map/list view, stay page with live room quotes, reviews, nearby spots, favorites | ✅ done |
| 5. Geo, spots, weather | Explore page (near me via browser location, featured places, provinces, radius), nearby stays and scenic spots, 24-hour and 7-day Open-Meteo forecasts on explore and stay pages, OpenStreetMap spot importer | ✅ done |
| 6–8 | Booking + payments, reviews, hardening | planned |

Pages that later phases will build (some dashboard sections) currently show a localized "Coming soon" page, so no link dead-ends. The stay page's *Reserve* button is disabled until online booking arrives in phase 6.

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
| `bat.host@example.com` | Verified host with 4 listings | `/owner` |
| `oyunaa.host@example.com` | Verified host with 4 listings | `/owner` |
| `admin@example.com` | Admin | `/admin` |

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
| `npm run start:test` | Production server that reads forecasts from the local Open-Meteo stand-in (port 4010) |
| `npm run test:explore` | Browser test of the explore page, geolocation, nearby stays and spots, and weather cards (run against `start:test`) |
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
src/server/storage/     media storage driver (local disk; S3/R2 later)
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
public/geo/             offline map data: Mongolia outline, lakes and rivers (Natural Earth)
tests/e2e/              Playwright scripts (auth smoke, listing flow, discovery, explore); fixtures/ holds the Open-Meteo stand-in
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

