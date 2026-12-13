# GERSTAY: System Design (v0.2)

> **Status:** All eight roadmap phases are implemented (see §11). See the README for setup and [`DEPLOY.md`](DEPLOY.md) for production. Versions in use: Next.js 16.5 (App Router, Cache Components), React 19.3, Tailwind CSS 4, next-intl 4, Drizzle ORM 0.45, PostgreSQL 16 + PostGIS 3.

> A booking platform for tourists in Mongolia and beyond: book ger camps, hotels and guesthouses, find scenic spots near you and check the weather forecast. Available in English, Mongolian (Монгол) and Chinese (中文).

---

## 1. Goals and constraints

| Area | Decision driver |
|---|---|
| Audience | International tourists (EN), domestic travellers (MN) and the large Chinese visitor segment (ZH) |
| Inventory | Many properties are **ger camps**: several identical units, seasonal (often May–Oct), remote, patchy connectivity |
| Payments | Domestic users pay with **QPay** (QR codes or bank apps). Foreign users pay by **card, Alipay or WeChat Pay** |
| Maps / POI | Commercial POI databases cover rural Mongolia poorly, so OSM/Wikidata data is combined with **curated** scenic spots |
| Team size | One codebase that a small team can run, so we use a modular monolith rather than microservices |

---

## 2. System architecture

```
                         ┌──────────────────────────────────────────────┐
  Browser / Mobile web   │  Next.js App (TypeScript)                    │
  ───────────────────►   │                                              │
  • Geolocation API      │  ┌──────────── Presentation ───────────────┐ │
  • MapLibre GL map      │  │ /[locale]/... React Server Components   │ │
  • next-themes (dark)   │  │ Client islands: map, date picker, chat  │ │
                         │  └─────────────────────────────────────────┘ │
                         │  ┌──────────── Application ────────────────┐ │
                         │  │ Server Actions + Route Handlers (/api)  │ │
                         │  │ proxy.ts: i18n routing + role guards    │ │
                         │  └─────────────────────────────────────────┘ │
                         │  ┌──────────── Domain services ────────────┐ │
                         │  │ auth · properties · search · inventory  │ │
                         │  │ booking · payments (provider adapters)  │ │
                         │  │ geo (nearby/POI) · weather · reviews    │ │
                         │  │ notifications · media                   │ │
                         │  └─────────────────────────────────────────┘ │
                         └───────┬──────────┬───────────┬───────────────┘
                                 │          │           │
            ┌────────────────────┘          │           └──────────────────────┐
            ▼                               ▼                                  ▼
  ┌──────────────────┐         ┌─────────────────────────┐        ┌──────────────────────────┐
  │ PostgreSQL 16+   │         │ Redis (Upstash)         │        │ Object storage (R2 / S3) │
  │ + PostGIS        │         │ • weather/POI cache     │        │ property & room photos   │
  │ + btree_gist     │         │ • rate limiting         │        │ presigned uploads        │
  │ (Drizzle ORM)    │         │ • booking-hold timers   │        └──────────────────────────┘
  └──────────────────┘         └─────────────────────────┘
                                 External APIs
  ┌───────────────┬───────────────┬────────────────┬──────────────┬──────────────┬─────────────┐
  │ MapTiler      │ Overpass (OSM)│ Open-Meteo     │ QPay v2      │ Stripe       │ Resend      │
  │ tiles+geocode │ + Wikidata    │ forecast       │ MNT QR pay   │ cards/Alipay │ email       │
  └───────────────┴───────────────┴────────────────┴──────────────┴──────────────┴─────────────┘
              ▲ webhooks: /api/webhooks/stripe, /api/webhooks/qpay
  Background jobs (cron / Vercel Cron or Inngest): expire holds, send reminders,
  mark stays completed, sync FX rates, refresh curated POI images
```

### Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js (App Router) + TypeScript** | SSR/SEO for listing pages, server actions, one deployable |
| Styling | **Tailwind CSS + shadcn/ui** (Radix primitives) | Accessible components that you own in the repo; design tokens through CSS variables |
| Theme | **next-themes** | `class`-based dark mode, follows the system preference, no flash on load |
| i18n | **next-intl** | Locale-prefixed routes (`/en`, `/mn`, `/zh`), ICU plurals, `Intl` dates and currency |
| DB | **PostgreSQL + PostGIS** | Radius and bounding-box queries (`ST_DWithin`), strong transactions for inventory |
| ORM | **Drizzle ORM** + drizzle-kit migrations | SQL-first, native PostGIS `geometry` column support |
| Auth | **Better Auth**: email+password, Google; database sessions; role as a user field | First-class email/password and DB sessions, Drizzle adapter, built-in rate limiting. (Auth.js v5 is still beta and its maintainers now point new projects to Better Auth.) |
| Validation | **Zod** (shared client/server) | One schema for forms, actions and API inputs |
| Forms | React Hook Form | |
| Data fetching (client) | TanStack Query | Caches map, weather and nearby results |
| Map rendering | **MapLibre GL JS** (react-map-gl) | Open source, vector tiles, labels in all three languages |
| Jobs | Vercel Cron (simple) or Inngest (retries/workflows) | Hold expiry, emails |
| Testing | Vitest (unit), Playwright (E2E) | |
| Hosting | Vercel / any Docker host; DB on Neon or Supabase (both offer PostGIS) | Choose an Asia region (e.g. Tokyo/Seoul/Singapore) for latency from MN/CN |

---

## 3. Recommended external APIs

### 3.1 Maps and geocoding
| Option | Use | Notes |
|---|---|---|
| **MapTiler Cloud** (recommended) | Vector tiles, geocoding, reverse geocoding | Free tier for development; map labels can be switched to `mn` / `zh` / `en`, so the map follows the UI language |
| Mapbox GL | Alternative | Polished, pay-per-load pricing |
| Google Maps Platform | Alternative | Best global POI data but costly; weaker in rural Mongolia |
| Browser **Geolocation API** | User's position | Ask **on click** ("Show what's near me"), never on page load |

### 3.2 Scenic spots / landscapes
| Source | What we pull |
|---|---|
| **Overpass API (OpenStreetMap)** | `tourism=viewpoint\|attraction`, `natural=peak\|waterfall\|water\|spring\|sand\|volcano`, `leisure=nature_reserve`, `boundary=national_park`, `historic=*` |
| **Wikidata / Wikipedia GeoSearch** | Multilingual names, short descriptions and images (Wikimedia Commons) |
| **Curated `scenic_spots` table** | Admin- and owner-added spots (e.g. Khövsgöl Lake, Orkhon Waterfall, Khongoryn Els) with EN/MN/ZH copy and photos. **This source wins** when the same spot appears in several sources |

Results are cached in Redis by geohash (precision ~5, about 5 km) for 24 h. Public Overpass instances are rate limited, so for production self-host Overpass or pre-import a Mongolia OSM extract.

### 3.3 Weather
| Option | Notes |
|---|---|
| **Open-Meteo** (recommended) | Hourly and 16-day forecast, no key needed for development. **Commercial use needs their paid API plan.** Good coverage of Central Asia |
| OpenWeatherMap One Call 3.0 | Alternative, pay per call after the free quota |
| Tomorrow.io | Alternative with severe-weather alerts |

Cache per rounded coordinate (2 decimals ≈ 1 km) for 30 min. Show the current conditions, the next 24 h and a 7-day forecast, plus a "best time to visit" hint for each spot (sunrise/sunset times are useful for photographers).

### 3.4 Payments
A provider-agnostic `PaymentProvider` interface lets each market use its own method:

```ts
interface PaymentProvider {
  createPayment(booking, opts): Promise<{ providerRef: string; redirectUrl?: string; qr?: QrPayload }>;
  verifyPayment(providerRef): Promise<PaymentStatus>;   // used by both webhooks and polling
  refund(paymentId, amount): Promise<RefundResult>;
}
```

| Provider | Audience | Integration |
|---|---|---|
| **QPay v2** (recommended for MN) | Domestic users; works with every major Mongolian bank app | Create invoice → show QR + bank deeplinks → callback URL. **Treat the callback only as a signal and confirm through the `payment/check` endpoint** before marking a booking paid |
| **Stripe** (international) | Cards, Apple/Google Pay, **Alipay & WeChat Pay** for Chinese visitors | Checkout Session or Payment Element. Verify the webhook signature. ⚠️ Stripe requires a business entity in a supported country, and Mongolia is not currently one, so confirm your entity's eligibility |
| SocialPay (Golomt) / MonPay / StorePay | Optional MN extras | Later phase |
| Alipay+ / direct WeChat Pay | If Stripe is not available to you | Alternative route for CN wallets |

Prices are stored in **MNT** (the source of truth). Other currencies are converted for display only, using daily FX rates (Bank of Mongolia official rates or an FX API). The charge currency depends on the provider: QPay charges in MNT. As built, Stripe also charges in MNT (sent in hundredths, so ×100), so the amount the guest saw is the amount charged; cards from abroad are converted by the card issuer. Checkout uses the payment methods enabled in the Stripe Dashboard, and Stripe only offers those that support the charge currency: check that Alipay and WeChat Pay are offered for MNT on the live account, and if not, charge Chinese visitors in CNY or USD at a locked quote (an open item, see §12).

### 3.5 Other services
- **Resend** (or AWS SES): transactional email in all three languages (React Email templates)
- **Cloudflare R2 / S3**: image storage with presigned uploads, images served through `next/image`
- **Google Cloud Translation** (optional): an "auto-translate my listing" button for owners, who review the result. (DeepL does not currently support Mongolian.)
- **Sentry**: error monitoring. **PostHog / Plausible**: analytics

---

## 4. Database schema

### 4.1 Entity overview

```mermaid
erDiagram
  users ||--o| owner_profiles : "has (owners)"
  users ||--o{ bookings : makes
  users ||--o{ reviews : writes
  users ||--o{ favorites : saves
  owner_profiles ||--o{ properties : owns
  properties ||--o{ property_translations : "localized as"
  properties ||--o{ property_images : has
  properties ||--o{ property_amenities : has
  amenities ||--o{ property_amenities : ""
  properties ||--o{ room_types : offers
  room_types ||--o{ room_type_translations : "localized as"
  room_types ||--o{ inventory_days : "per-date stock & price"
  bookings ||--|{ booking_items : contains
  room_types ||--o{ booking_items : ""
  bookings ||--o{ payments : "paid by"
  payments ||--o{ refunds : ""
  bookings ||--o| reviews : "reviewed by"
  scenic_spots ||--o{ scenic_spot_translations : "localized as"
```

### 4.2 Tables (key columns)

**users**
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| email | citext UNIQUE | |
| name, phone, avatar_url | text | |
| role | enum `tourist \| owner \| admin` | chosen at sign-up; separate sign-up flows |
| preferred_locale | enum `en \| mn \| zh` | |
| preferred_currency | char(3) | display only |
| email_verified | boolean | |
| created_at, updated_at | timestamptz | |

Auth tables (Better Auth): **sessions** (token, expiry, IP, user agent), **accounts** (one row per login method; `provider_id = 'credential'` holds the scrypt password hash, `google` holds OAuth tokens) and **verifications** (email verification and password-reset tokens). Users have no password column.

**owner_profiles**: `user_id PK/FK`, `business_name`, `business_reg_no`, `verification_status enum(pending|verified|rejected)`, `payout_method jsonb` (bank/IBAN; encrypt it), `qpay_merchant_id NULL`, `stripe_account_id NULL` (if you use Stripe Connect payouts later).

**properties**
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| owner_id | uuid FK → owner_profiles | |
| slug | text UNIQUE | SEO URLs |
| type | enum `ger_camp \| hotel \| guesthouse \| hostel \| lodge \| homestay` | |
| status | enum `draft \| pending_review \| published \| suspended` | admin approves before publishing |
| location | geometry(Point, 4326) | GiST index |
| address_line, aimag (province code from `src/lib/aimags.ts`, translated in the UI), soum (district), city, country | text | |
| star_rating | smallint NULL | |
| season_start, season_end | date-less month/day (smallint pairs) | for seasonal ger camps |
| check_in_time, check_out_time | time | |
| cancellation_policy | enum `flexible \| moderate \| strict` | drives refunds |
| avg_rating, review_count | numeric, int | denormalized |
| created_at, updated_at | timestamptz | |

**property_translations**: `(property_id, locale)` PK, `name`, `short_description`, `description`, `house_rules`, `is_machine_translated bool`. Search falls back to `en` when a locale is missing.

**property_images**: `id`, `property_id`, `url`, `alt` (jsonb per locale), `sort_order`, `is_cover`.

**amenities**: `id`, `code` (e.g. `wifi`, `hot_shower`, `horse_riding`, `stove_heating`), `icon`, `labels jsonb {en,mn,zh}`. **property_amenities**: `(property_id, amenity_id)`.

**room_types** (a hotel room type, or a ger type in a camp)
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| property_id | uuid FK | |
| max_guests | smallint | |
| bed_config | jsonb | |
| total_units | smallint | e.g. 12 identical tourist gers |
| base_price_mnt | integer | price per night in MNT |
| min_nights | smallint | |
| is_active | bool | |

**room_type_translations**: `(room_type_id, locale)` PK, `name`, `description`.

**inventory_days**: per-date stock and pricing, which avoids overbooking
| column | type | notes |
|---|---|---|
| room_type_id | uuid FK | PK part |
| date | date | PK part |
| units_total | smallint | defaults from room_types.total_units |
| units_held | smallint | unpaid holds (≤ 15 min) |
| units_booked | smallint | |
| price_mnt | integer NULL | override, e.g. Naadam festival week |
| is_closed | bool | owner blocks dates |
| CHECK | `units_held + units_booked <= units_total` | Enforced by the DB, so the last unit cannot be sold twice |

**bookings**
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| code | text UNIQUE | human-friendly, e.g. `GS-7K2Q9M` |
| tourist_id | uuid FK → users | |
| property_id | uuid FK | |
| check_in, check_out | date | `CHECK (check_out > check_in)` |
| guests_adults, guests_children | smallint | |
| status | enum `pending_payment \| confirmed \| cancelled \| expired \| completed \| no_show` | |
| hold_expires_at | timestamptz | |
| subtotal_mnt, fees_mnt, taxes_mnt, total_mnt | integer | always computed on the server |
| display_currency, fx_rate | char(3), numeric | for receipts |
| special_requests | text | |
| guest_contact | jsonb | name/phone/email snapshot |
| cancelled_at, cancellation_reason | | |
| created_at, updated_at | timestamptz | |

**booking_items**: `id`, `booking_id`, `room_type_id`, `units`, `nightly_prices jsonb` (snapshot of each night's price), `line_total_mnt`.

**payments**
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| booking_id | uuid FK | |
| provider | enum `qpay \| stripe \| socialpay` | |
| provider_ref | text UNIQUE | QPay invoice_id / Stripe PaymentIntent id |
| amount, currency | integer (minor units), char(3) | |
| status | enum `initiated \| pending \| succeeded \| failed \| refunded \| partially_refunded` | |
| idempotency_key | text UNIQUE | |
| raw_last_event | jsonb | for debugging and audit |
| paid_at, created_at | timestamptz | |

**refunds**: `id`, `payment_id`, `amount`, `reason`, `status`, `provider_ref`, `created_at`.

**webhook_events**: `id`, `provider`, `event_id UNIQUE`, `payload jsonb`, `processed_at`. Makes webhooks idempotent.

**reviews**: `id`, `booking_id UNIQUE` (only verified stays can be reviewed), `property_id`, `tourist_id`, `rating smallint 1–5`, sub-ratings (`cleanliness`, `location`, `value`, `hospitality`), `body`, `locale`, `owner_reply`, `created_at`. As built (phase 7) also `status` (`published` / `pending` / `hidden`), `moderation_note`, `moderated_at/by`, `report_reason`, `report_note`, `reported_at/by` and `updated_at` (migration 0007).

**favorites**: `(user_id, property_id)` PK.

**scenic_spots**: `id`, `location geometry(Point)`, `category enum(lake|mountain|waterfall|desert|steppe|forest|hot_spring|historic|viewpoint|national_park)`, `source enum(curated|osm|wikidata)`, `external_id`, `image_url`, `best_season`, `is_featured`. **scenic_spot_translations**: `(spot_id, locale)`, `name`, `description`.

**fx_rates**: `(base, quote, date)` PK, `rate`.

### 4.3 Key indexes
- `properties USING GIST (location)` and `scenic_spots USING GIST (location)`
- `properties (status, type)`, `property_translations USING GIN (to_tsvector('simple', name || ' ' || description))` for text search (Mongolian and Chinese need the `simple` config or `pg_trgm`; Meilisearch is an option later)
- `inventory_days (room_type_id, date)` (PK)
- `bookings (tourist_id, created_at DESC)`, `bookings (property_id, check_in)`
- `bookings (status, hold_expires_at)` for the expiry job

---

## 5. Core flows

### 5.1 Search
`GET /[locale]/search?q=&near=lat,lng&checkIn=&checkOut=&guests=&type=&priceMin=&priceMax=&amenities=&sort=`
1. Geo filter: `ST_DWithin(location, point, radius)`, or the map bounding box when the user pans ("search this area").
2. Availability filter: for each night in the range, `units_total - units_held - units_booked >= requested` and the date is not closed.
3. Price: the sum of nightly `COALESCE(price_mnt, base_price_mnt)`.
4. Sort by relevance, price, rating or distance. Results appear as a list and as map pins kept in sync.

**As built (phase 4):**
- **URL contract.** `q`, `aimag`, `type` and `amenity` (repeatable), `guests`, `checkIn`, `checkOut`, `priceMin`, `priceMax` (per night for the whole group), `rating` (4 or 4.5), `sort` (`recommended`, `price_asc`, `price_desc`, `rating`, `distance`), `page` (12 per page), `bbox=w,s,e,n` and `near=lat,lng`. Parsing (`src/lib/search/params.ts`) drops anything malformed. Bad dates (past, reversed, over 30 nights, half-filled) are dropped and the reason is shown.
- **Text.** `q` matches aimags by name or region ("Gobi", "Terelj", "Хөвсгөл", "库苏古尔") in any UI language (`src/lib/search/places.ts`), or soum, town, name and descriptions through `gerstay_fold()` = `lower(unaccent())` (migration 0005), so "khovsgol" finds "Khövsgöl".
- **Group fit.** A stay matches when one active room type can host the whole group with `ceil(guests / max_guests)` units (at most 10, and at most its total). With dates, every night must be in season, open and have that many free units, and the minimum stay must be met. The price is the real sum of nightly prices × units. Without dates, the base price is used. One SQL query (`searchStays`) returns the cheapest fitting offer per stay, the page and the total count.
- **UI.** One GET form wraps the page: checkboxes, radios and the sort select apply on change, and text fields apply on submit. Without JavaScript the form still works natively. Results dim while the next page renders. The map (MapLibre, `src/components/search/search-map.tsx`) shows price pins that highlight with their card, a popup per pin, and *Search this area* after the guest pans or zooms. Below 1280 px a floating button switches between list and map, and below 1024 px filters open as a full-screen sheet.
- **Stay page** (`/stays/[slug]?checkIn=&checkOut=&guests=`). Content in the best locale (with `lang` set when it falls back), gallery with a full-screen viewer, amenities, per-room quotes with the reason a room can't be booked (too many guests, minimum stay, off season, closed, sold out), policies, map with nearby scenic spots (within 200 km), reviews with sub-ratings, host card, JSON-LD (`LodgingBusiness`/`Hotel`) and a favorite button. Hosts and admins can preview unpublished listings (labelled, no JSON-LD). Everyone else gets the not-found screen. *Reserve* (sidebar, best offer) and each room's *Reserve* link open the booking form; without dates the sidebar asks for them.
- **Maps** come from `src/components/map/base-map.ts`: a tile provider's light and dark styles when `NEXT_PUBLIC_MAPTILER_KEY` or `NEXT_PUBLIC_MAP_STYLE` is set, otherwise a self-hosted outline of Mongolia with lakes and rivers (Natural Earth, `public/geo/`). Maps follow the theme toggle.

### 5.2 Booking and payment (no overbooking)
```
Tourist picks dates/room ─► Server Action createBooking()
   BEGIN;
     SELECT … FROM inventory_days WHERE room_type_id=$1 AND date BETWEEN … FOR UPDATE;
     verify availability + recompute price server-side
     UPDATE inventory_days SET units_held = units_held + n …;   -- CHECK constraint guards
     INSERT bookings(status='pending_payment', hold_expires_at=now()+15min)
   COMMIT;
─► /checkout/[bookingId]  (countdown timer, choose QPay | Card/Alipay/WeChat)
─► provider.createPayment()  → QR (QPay) or redirect (Stripe)
─► Webhook / polling ─► provider.verifyPayment() ─► in one transaction:
       units_held -= n, units_booked += n; booking.status='confirmed'; payment.succeeded
─► Email confirmation (in the tourist's locale) + notify owner
Cron every minute: expired pending bookings → release held units, status='expired'
```
Cancellation applies the property's policy, issues a refund through the provider, and moves the units from `units_booked` back to available.

**As built (phase 6):**
- **Holds** (`src/server/booking/core.ts`, no Next.js imports so `tests/holds.ts` can drive it directly). `createHold` first releases lapsed holds, then validates the room, dates, guests, minimum stay, season and the guest's open holds (3 at most), inserts any missing `inventory_days` rows, locks the nights `FOR UPDATE` in date order (no deadlocks between overlapping holds), refuses closed or sold-out nights, adds to `units_held`, and writes the booking (`GS-` + 6 characters, retried on collision) with one `booking_items` row holding the nightly prices. Deadlocks and serialization failures are retried. Prices are recomputed on the server; fees and taxes are 0 for now (`total = subtotal`).
- **Payments** (`src/server/payments`). Two providers behind one interface: QPay v2 (token cached until expiry, invoice with a per-payment callback URL carrying an HMAC token, `payment/check`, full refunds through `DELETE /v2/payment/refund/{id}`) and Stripe Checkout (MNT, `expires_at` at least 31 minutes ahead as Stripe requires, idempotency keys, locale `zh`/`en`/auto). Choosing a method again reuses the open payment. Only providers with keys appear at checkout.
- **Confirmation** goes through `syncPayment()`, whatever triggered it: the Stripe webhook (signature verified, deduplicated in `webhook_events`, 503 while still pending so Stripe retries), the QPay callback (token checked), or the checkout page polling every 3 s (`checkPaymentAction`). It asks the provider, then in one transaction locks the payment, marks it succeeded and moves the units from held to booked. Under-payment stays pending. If the hold already lapsed, the nights are taken again when still free; otherwise the booking is cancelled as *unavailable* and refunded in full automatically. Other open payments for the booking are cancelled afterwards.
- **Expiry.** `GET /api/cron/bookings` (Bearer `CRON_SECRET`, constant-time compare) releases lapsed holds in batches with `SKIP LOCKED` and marks finished stays completed. A payment racing the sweep is safe: both lock the booking row.
- **Cancellation** (`cancelAndRefund`). Guests cancel from the trip page, which previews the refund from `refundQuote()` (`src/lib/booking/policy.ts`: flexible = full refund until 24 h before arrival, moderate = full until 5 days, strict = 50% until 14 days; arrival is check-in time in Ulaanbaatar). Hosts cancel from the booking page and always refund in full. An unpaid hold can be released from checkout. Refunds are rows in `refunds` (pending → succeeded/failed/manual); QPay only refunds whole payments, so partial QPay refunds are marked *manual* for the team. The payment becomes `refunded` or `partially_refunded`.
- **Emails** (`src/server/email`): confirmation to the guest and a new-booking notice to the host; cancellation (or *payment arrived too late, refunded*) to both. Guests get the booking's locale, hosts their preferred locale. Resend when `RESEND_API_KEY` is set, JSON files in `storage/outbox/` otherwise; failures are logged, never thrown. Sent after the response (`after()`).
- **Pages.** `/book/[slug]` (form + summary; sign-in required, returns there after login), `/checkout/[code]` (countdown, QPay QR and bank links, Stripe redirect, confirmed / lapsed / cancelled states; a lapsed page keeps checking for 45 s in case a payment lands), `/tourist/trips/[code]`, and `/owner/bookings` with upcoming / past / cancelled tabs and a detail page. Hosts never see unpaid or lapsed holds.
- **Tests.** `npm run test:holds` (database: 10 guests racing for 2 units, expiry, late payment with the room resold or still free, confirm racing the sweep, refunds and the counters invariant). `npm run test:booking` (browser, against `npm run start:test`): the whole flow through a local payment sandbox (`tests/e2e/fixtures/payments.cjs`) that imitates QPay's API and bank app and Stripe's Checkout, refunds and signed webhooks.

**As built (phase 7, post-stay):**
- **Who can review** (`src/server/reviews/core.ts`, no Next.js imports so `tests/reviews.ts` drives it directly; rules in `src/lib/reviews/rules.ts`). The guest of a completed (or confirmed and already ended) booking, from check-out day until 30 days after, once per booking (`booking_id UNIQUE`, insert `ON CONFLICT DO NOTHING` under a `FOR UPDATE` lock on the booking). Writing a review marks a finished confirmed stay completed. Overall rating 1–5 is required; cleanliness, location, value and hospitality are optional; text up to 2,000 characters.
- **Moderation.** Text that looks like contact details (links, emails, 7+ digit phone numbers, messaging handles) is held as `pending` with reason *contact details*. Hosts can reply in public once (editable, removable) and report a published review once (offensive, personal information, not about the stay, spam, other + note); a reported review stays up until an admin decides. `/admin/reviews` (queue / hidden / all, 25 per page) approves held reviews, dismisses reports, hides (internal note required), restores and removes host replies. Every change is a guarded transition under row locks, so two moderators can't both act. `properties.avg_rating` and `review_count` are recomputed from published reviews in the same transaction (`refreshRating`).
- **No-shows.** The host (or an admin) can mark a confirmed or completed booking a no-show from check-in day until 7 days after check-out, if the guest hasn't reviewed. The guest is emailed and can't review; nothing is refunded.
- **Emails** (`src/server/email/reviews.ts`, sent with `after()`): a review request when the cron route completes a stay (guest's booking locale), a new-review notice to the host when a review goes live (host's locale), the host's first reply to the guest, and the no-show notice. `src/i18n/request.ts` honours an explicit `getTranslations({ locale })`, so an email triggered from a page in one language is written in the recipient's.
- **Pages.** Trip page: review form (radio-based star pickers, keyboard and screen-reader friendly), the guest's review and its state. `/tourist/reviews`: stays to review with their deadline, and reviews written. `/owner/reviews`: needs a reply / all / reported, reply and report inline; held reviews are not shown to hosts. Owner booking page: the guest's review and the no-show control. Stay page: published reviews only, with *Show all* to `/stays/[slug]/reviews` (20 per page).
- **KPIs** (`src/server/queries/kpis.ts`). Revenue is attributed to the check-in month: confirmed, completed and no-show bookings earn their total; cancelled ones keep what was paid minus refunds. Host overview: arrivals in 30 days, revenue and bookings over 12 months, occupancy for the next and last 30 days (room-nights sold ÷ room-nights on sale: published listings, active room types, in season, not closed), average nightly rate, booked ahead, cancellation rate, reply rate and unanswered reviews, and a 12-month revenue chart (`src/components/dashboard/revenue-chart.tsx`: one series, columns ≤ 24 px with rounded tops, hairline grid, peak and latest labelled, tooltip on hover and focus, table view; `--chart-1` is validated for both themes). Admin overview: paid in the last 30 days, refunds and refunds waiting for manual action, platform occupancy, the review queue and the platform revenue chart.
- **Tests.** `npm run test:reviews` (database: eligibility windows, concurrency on the same booking, held reviews, moderation transitions and races, reports, no-show windows, rating cache). `npm run test:e2e:reviews` (browser, against `npm run start:test`): the guest, host, admin and Chinese/Mongolian flows above, including the emails in the outbox.

### 5.3 Geolocation, nearby places and weather
1. On `/explore` the user clicks **"Use my location"**, which calls `navigator.geolocation.getCurrentPosition` (high accuracy off, 10 s timeout).
2. If the user denies permission or it fails, fall back to a manual place search (MapTiler geocoding), a list of popular destinations, or the approximate location from IP.
3. In parallel the client calls:
   - `GET /api/nearby?lat&lng&radius=50km` → properties from PostGIS, curated spots, then OSM/Wikidata spots (deduplicated and cached)
   - `GET /api/weather?lat&lng` → Open-Meteo, normalized and cached
4. Map with pins for stays (with price) and spots (with category icon), a weather card, and "stays near this spot" when a spot is selected.
5. Privacy: coordinates are rounded before caching and logging. Precise location is never saved unless the user saves a place.

**As built (phase 5):**
- **Server-rendered, URL-driven.** Instead of client calls to `/api/nearby` and `/api/weather`, `/explore` is a server page that reads the URL (`src/lib/explore/params.ts`): `near=lat,lng` (rounded to 2 decimals, about 1 km), `spot=<uuid>`, `aimag=<code>` (province centre), `radius` (50, 100, 200 or 400 km; default 200) and `locate=1` (ask for the location on arrival, used by the home page's *Near me*). Results are shareable, work with the back button, and need no extra API surface. Route handlers can be added later for a mobile app.
- **Location.** *Use my location* calls `getCurrentPosition` (high accuracy off, 10 s timeout, positions up to 10 min old reused) and navigates to the rounded point. Refused, unsupported and failed lookups each get a message, and the page stays usable. There is no IP or geocoding fallback yet: the overview offers featured spots and a province picker instead. Coordinates are never stored or logged, and only rounded points reach Open-Meteo.
- **Nearby queries** (`src/server/queries/explore.ts`, PostGIS `ST_DWithin` on geography): spots within the radius, nearest first (24 max), and stays within the radius (12 max). When no stay is in range, the 4 closest are shown with a notice. A selected spot shows its description, best season and an OpenStreetMap link, *Stays near this spot*, and other places nearby.
- **Weather** (`src/server/weather`, `src/components/weather/weather-card.tsx`). One Open-Meteo forecast call per rounded point (current conditions, 24 hours, 7 days, sunrise/sunset, `timezone=auto`), validated with zod and cached with `"use cache"` (`cacheLife` 30 min; failures for 1 min, returned as `{ ok: false }` because cached functions can't throw). The card shows the current temperature, feels-like, wind, humidity, sun times, a 3-hourly strip, a 7-day list and an advisory when thunderstorms, heavy rain or snow, or wind of 45 km/h or more are forecast within 3 days. An outage renders "forecast unavailable" in the card only. It appears on explore pages and in each stay page's location section. In-process caching stands in for Redis until phase 8.
- **Spots.** 11 curated spots (seed) plus optional OpenStreetMap data: `npm run spots:fetch` runs one Overpass query for named peaks and volcanoes, waterfalls, hot springs, viewpoints, lakes, dunes, historic sites, monasteries and protected areas in Mongolia (major features filtered by Wikidata tags) and writes `scripts/data/osm-spots.json`. `db:seed` imports it, skipping features within a category-specific distance of a curated spot (for example 25 km for lakes, 3 km for waterfalls) and upserting on `(source, external_id)`. Names come from `name:en`/`int_name`, `name:mn` and `name:zh`. OSM spots carry the ODbL credit on the explore page. Wikidata descriptions are not fetched yet.
- **Tests.** `tests/e2e/explore.cjs` runs against `npm run start:test`, which points `OPEN_METEO_URL` at a local stand-in (`tests/e2e/fixtures/open-meteo.cjs`) that returns fixed forecasts and a 503 for one point, so the suite never depends on the real API.

---

## 6. Roles, auth and dashboards

| | Tourist | Property owner | Admin (internal) |
|---|---|---|---|
| Sign-up | `/signup` (default) | `/signup/owner`: adds business details, then verification | Seeded / invited |
| Dashboard | `/tourist`: upcoming and past trips, favorites, reviews, profile, payment receipts | `/owner`: KPIs (occupancy, revenue, upcoming arrivals), listings CRUD, photo manager, **availability and rate calendar**, bookings (accept/cancel/mark no-show), reviews and replies, payouts | Approve listings and owners, curate scenic spots, handle disputes |
| Guarding | `src/proxy.ts` checks the session role for `/tourist/*`, `/owner/*` and `/admin/*`. **Every server action re-checks the role and ownership** (`property.owner_id === session.user.id`); the proxy check alone is not enough | | |

One account can upgrade from tourist to owner. Store `role` as the primary role, and add a `user_roles` table later if you need several roles per account.

**As built (phase 2):**
- Sign-up through the public auth API always creates a `tourist`. The role field is not accepted as input.
- `/signup/owner` either creates an account and then calls the `becomeHost` server action, or upgrades the signed-in traveller. That action creates the `owner_profiles` row (status `pending`) and sets `role = owner`. Admins are only created in the database.
- `src/proxy.ts` redirects signed-out visitors to `/{locale}/login?next=…`. Each dashboard layout then verifies the session and role against the database (`requireRole`) inside a `<Suspense>` boundary. Admins can open any area.
- Sign-in and sign-up are limited to 5 attempts per minute per IP (in-memory; move to Redis before running more than one instance).
- Not built yet (needs transactional email): email verification and password reset.

**As built (phase 3, owner listings):**
- **Flow.** `/owner/properties/new` takes type, name (in the host's UI language) and aimag, creates a `draft` at the aimag's centre, and opens the editor at `/owner/properties/[id]` with tabs Details, Description, Photos, Rooms & prices and Calendar. A checklist (name, summary + description, location, a bookable room type, a photo) gates *Submit for review*.
- **Status machine.** Host: `draft → pending_review` (submit), `pending_review → draft` (withdraw), `published → draft` (unpublish), delete a never-booked draft. Admin (`/admin/listings`): approve `pending_review → published` (only when the host is verified), send back `→ draft`, suspend/reinstate. `/admin/hosts` verifies or rejects hosts; rejecting suspends their live listings. Every transition is a conditional `UPDATE … WHERE status = from`, so concurrent changes fail cleanly. Edits to a live listing stay live.
- **Ownership.** Pages and actions load listings through `getEditableProperty(user, id)` (host's own, or any for admins) after validating the UUID. Another host's listing renders the not-found screen. Because pages stream, its HTTP status is 200.
- **Content** is stored per locale in `property_translations`. Guests get the requested locale, else English, else any (`propertyText()` lateral join in `src/server/db/sql.ts`). Clearing every field of a language removes it, but a listing keeps at least one name. Slugs are `slugified-name-xxxxxx` (Cyrillic transliterated, random suffix) and never change.
- **Photos.** Uploads go through a Route Handler, are capped at 15 MB and 24 per listing, are decoded and re-encoded to WebP (≤2000 px, EXIF orientation applied, all metadata dropped) with sharp, and are checked for same origin. The `MediaStorage` interface has a local-disk driver (served immutable at `/media/*`, keys validated against traversal). The S3/R2 driver is phase 8.
- **Rooms and inventory.** A new room type gets 365 nights of `inventory_days`. Changing the unit count moves nights that used the old default to the new one, and caps hand-set nights. It is refused if any future night already has more units held or booked.
- **Calendar.** A month grid per room type (`?room=&month=`), from the current month to 18 months ahead. Select nights (click, shift-click or type dates) and set or clear a price, close or open, or set units. It upserts missing nights in one statement and refuses past dates, ranges over a year, and units above the room's total or below what's committed.
- **Seasons.** `gerstay_in_season(night, start, end)` (migration 0004, mirrored in `src/lib/listing/season.ts`) handles seasons that wrap New Year. Availability is in season **and** not `is_closed`.

---

## 7. UI/UX and design system

### 7.1 Palette: "Twilight over the lake"
Water-blue tones dominate. Sunset coral and dusk lavender are accents. All values are CSS variables used by Tailwind and shadcn.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `#F4F8FB` mist | `#0A1524` night lake | page |
| `--surface` / card | `#FFFFFF` | `#11223A` | cards, sheets |
| `--primary` | `#1D6A96` lake blue | `#5AAEE0` | buttons, links, active states |
| `--primary-strong` | `#13486A` deep water | `#8CCBF0` | hover, headings |
| `--secondary` | `#7A6BB8` dusk lavender | `#A99BE0` | chips, secondary accents |
| `--accent` | `#F08A67` sunset coral | `#FF9E7D` | key CTA ("Reserve"), price highlights |
| `--warm` | `#F5B46A` amber glow | `#F7C27F` | ratings, badges |
| `--foreground` | `#0E2033` | `#E4EDF5` | body text |
| `--muted` | `#5B6E82` | `#93A7BC` | secondary text |
| `--border` | `#D9E4EE` | `#1F3450` | |
| Hero gradient | `#13486A → #1D6A96 → #7A6BB8 → #F08A67` | `#0A1524 → #13355A → #4B3F7A → #C9684F` | landing hero, auth backgrounds |

Coral (`#F08A67`) fails contrast as text on white, so use it as a background with dark text (`#0E2033`). Check every pair against WCAG AA during the build.

### 7.2 Principles
- Mobile first: most tourists browse on phones in the field. Large tap targets, a bottom sheet over the map, and a sticky "Reserve" bar.
- A search bar on the home page (where, dates, guests), plus "Near me" and an inspiration grid of landscapes.
- The language switcher (EN / МН / 中文) and the theme toggle (sun/moon/system) sit in the header on every page and are remembered in a cookie.
- Skeleton loaders, optimistic favorites, and a clear empty state when location permission is denied.
- Fonts: **Inter** (Latin + Cyrillic) through `next/font`. Chinese uses the system CJK fonts (PingFang SC, Microsoft YaHei, Noto Sans CJK SC…). As built, a self-hosted Noto Sans SC was dropped in phase 8: its ~300 `@font-face` rules were 280 KB of render-blocking CSS on every page, in every language.
- Accessibility: Radix primitives, visible focus rings, `prefers-reduced-motion`, and a list alternative to the map.

---

## 8. Localization

- Routes: `/en/...`, `/mn/...`, `/zh/...` (default `en`). `src/proxy.ts` (Next 16's name for middleware) detects the language from `Accept-Language` or the cookie, and pages include `hreflang` alternates for SEO.
- **UI strings**: `messages/{en,mn,zh}.json`, using ICU message syntax for plurals and gender.
- **User-generated content**: the `*_translations` tables, with fallback order `requested → en → any`. Owners see a per-language completeness indicator.
- **Formatting**: `Intl.NumberFormat` for currency (`₮` MNT, `$`, `¥`) and `Intl.DateTimeFormat` for dates. Mongolian uses Cyrillic script (`mn-MN`) and Chinese uses Simplified characters (`zh-CN`); add `zh-TW` later if needed.
- **Map labels** follow the locale (MapTiler `language` option). **Emails** are rendered in the booking's locale.
- CI check: a script fails the build if a key is missing from any locale file.

---

## 9. Folder structure

```
gerstay/
├── docs/
│   └── ARCHITECTURE.md
├── drizzle/                       # generated SQL migrations
├── public/
│   ├── images/                    # static hero/landscape art
│   └── icons/
├── messages/
│   ├── en.json
│   ├── mn.json
│   └── zh.json
├── src/
│   ├── app/
│   │   ├── [locale]/
│   │   │   ├── layout.tsx                 # ThemeProvider, NextIntlClientProvider, header/footer
│   │   │   ├── page.tsx                   # landing: hero search, featured stays, landscapes
│   │   │   ├── (public)/
│   │   │   │   ├── search/page.tsx        # list + map, filters
│   │   │   │   ├── stays/[slug]/page.tsx  # property detail, gallery, rooms, reviews, nearby, weather
│   │   │   │   ├── explore/page.tsx       # geolocation map: spots + stays + weather
│   │   │   │   └── spots/[id]/page.tsx    # scenic spot detail
│   │   │   ├── (auth)/
│   │   │   │   ├── login/page.tsx
│   │   │   │   ├── signup/page.tsx        # tourist
│   │   │   │   └── signup/owner/page.tsx  # owner + business details
│   │   │   ├── checkout/[bookingId]/page.tsx
│   │   │   ├── bookings/[code]/confirmation/page.tsx
│   │   │   ├── tourist/                   # role-guarded
│   │   │   │   ├── layout.tsx
│   │   │   │   ├── page.tsx               # overview / upcoming trips
│   │   │   │   ├── trips/[code]/page.tsx
│   │   │   │   ├── favorites/page.tsx
│   │   │   │   └── settings/page.tsx
│   │   │   ├── owner/                     # role-guarded
│   │   │   │   ├── layout.tsx
│   │   │   │   ├── page.tsx               # KPIs
│   │   │   │   ├── properties/page.tsx
│   │   │   │   ├── properties/new/page.tsx            # multi-step listing wizard
│   │   │   │   ├── properties/[id]/edit/page.tsx
│   │   │   │   ├── properties/[id]/calendar/page.tsx  # availability & rates
│   │   │   │   ├── bookings/page.tsx
│   │   │   │   ├── reviews/page.tsx
│   │   │   │   └── payouts/page.tsx
│   │   │   └── admin/                     # listing approval, spot curation
│   │   ├── api/
│   │   │   ├── auth/[...all]/route.ts
│   │   │   ├── nearby/route.ts
│   │   │   ├── weather/route.ts
│   │   │   ├── geocode/route.ts
│   │   │   ├── uploads/presign/route.ts
│   │   │   ├── webhooks/stripe/route.ts
│   │   │   ├── webhooks/qpay/route.ts
│   │   │   └── cron/expire-holds/route.ts
│   │   └── globals.css                    # design tokens (light/dark)
│   ├── components/
│   │   ├── ui/                    # shadcn primitives
│   │   ├── layout/                # Header, Footer, LocaleSwitcher, ThemeToggle
│   │   ├── search/                # SearchBar, Filters, ResultsList
│   │   ├── map/                   # MapView, StayMarker, SpotMarker, LocateButton
│   │   ├── weather/               # WeatherCard, HourlyStrip, DailyForecast
│   │   ├── property/              # Gallery, RoomCard, AmenityList, ReviewList
│   │   ├── booking/               # DatePicker, GuestPicker, PriceBreakdown, HoldTimer
│   │   ├── payment/               # QPayQr, StripeCheckout
│   │   └── dashboard/             # StatCard, BookingTable, AvailabilityCalendar
│   ├── server/
│   │   ├── db/
│   │   │   ├── index.ts           # drizzle client
│   │   │   ├── schema/            # users.ts, properties.ts, inventory.ts, bookings.ts, ...
│   │   │   └── seed.ts            # demo camps, spots, users
│   │   ├── auth/                  # index.ts (Better Auth config), session.ts (getCurrentUser, requireRole)
│   │   ├── services/
│   │   │   ├── search.service.ts
│   │   │   ├── inventory.service.ts
│   │   │   ├── booking.service.ts
│   │   │   ├── review.service.ts
│   │   │   └── notification.service.ts
│   │   ├── payments/
│   │   │   ├── provider.ts        # PaymentProvider interface + registry
│   │   │   ├── qpay.ts
│   │   │   └── stripe.ts
│   │   ├── geo/
│   │   │   ├── overpass.ts
│   │   │   ├── wikidata.ts
│   │   │   └── nearby.service.ts  # merge + dedupe + cache
│   │   ├── weather/open-meteo.ts
│   │   ├── fx/rates.ts
│   │   └── actions/               # server actions grouped by feature
│   ├── i18n/
│   │   ├── routing.ts             # locales: ['en','mn','zh']
│   │   ├── request.ts
│   │   └── navigation.ts          # localized Link/redirect
│   ├── lib/
│   │   ├── validations/           # zod schemas shared client/server
│   │   ├── money.ts               # MNT minor units, formatting
│   │   ├── dates.ts
│   │   ├── cache.ts               # redis helpers
│   │   └── utils.ts
│   ├── hooks/                     # useGeolocation, useWeather, useNearby
│   ├── emails/                    # React Email templates
│   └── proxy.ts                   # next-intl + role guard (Next 16's middleware)
├── tests/
│   ├── unit/                      # pricing, availability, payment state machine
│   └── e2e/                       # search → book → pay (Stripe test / QPay sandbox)
├── .env.example
├── drizzle.config.ts
├── next.config.ts
├── docker-compose.yml             # postgis + redis for local dev
└── package.json
```

### Environment variables (`.env.example`)
```
DATABASE_URL=postgres://...
REDIS_URL=...
AUTH_SECRET=...
AUTH_GOOGLE_ID=...            AUTH_GOOGLE_SECRET=...
NEXT_PUBLIC_MAPTILER_KEY=...   # or NEXT_PUBLIC_MAP_STYLE=<style URL>; neither = offline outline map
OPEN_METEO_API_KEY=           # empty in dev (free tier), set for commercial plan
STRIPE_SECRET_KEY=...         STRIPE_WEBHOOK_SECRET=...   STRIPE_API_BASE=   # sandbox only
QPAY_CLIENT_ID=...            QPAY_CLIENT_SECRET=...      QPAY_INVOICE_CODE=...   QPAY_BASE_URL=...
MEDIA_DRIVER=local|s3        MEDIA_DIR=                  MEDIA_PUBLIC_URL=   # s3: public/CDN domain
S3_ENDPOINT=...  S3_REGION=...  S3_BUCKET=...  S3_ACCESS_KEY_ID=...  S3_SECRET_ACCESS_KEY=...
RESEND_API_KEY=...            EMAIL_FROM=...              EMAIL_OUTBOX_DIR=   # no key: JSON files
CRON_SECRET=...               # protects GET /api/cron/bookings
REQUIRE_EMAIL_VERIFICATION=   # 1 = confirm the address before signing in
CLIENT_IP_HEADER=             # header the reverse proxy sets (x-real-ip, cf-connecting-ip)
CSP_MAP_HOSTS=                # extra tile hosts for the Content Security Policy
LOG_FORMAT=  LOG_LEVEL=  APP_VERSION=
ALLOW_HTTP_APP_URL=           # test server only: allow http APP_URL in production mode
```
`DEPLOY.md` says which are required, which are read at build time, and what each optional one turns on.

---

## 10. Security and reliability checklist
- Prices are computed only on the server, and the client total is never trusted.
- Inventory is changed only inside transactions, and the DB `CHECK` constraint is the final guard.
- Stripe webhook signatures are verified, QPay payments are re-checked through the API, and events are deduplicated in `webhook_events`.
- Idempotency keys are used on payment creation.
- Login, sign-up, nearby and weather endpoints are rate limited with Redis.
- Owner payout details are encrypted; passwords are hashed with scrypt (Better Auth default).
- Uploads are restricted to image MIME types and a size limit, with EXIF data stripped.
- Audit fields are kept on booking status changes.
- External API failures degrade gracefully: if the weather API is down, the page still renders without the weather card.

**As built (phase 8, hardening):**
- **Status of the list above.** Done: server-side prices, transactional inventory with the `CHECK` guard, verified webhooks with re-checks and dedupe, idempotency keys, scrypt passwords, upload re-encoding with EXIF stripped, booking audit fields, graceful API failures. Rate limits cover sign-in, sign-up, password reset, verification emails, holds, reviews, review actions and photo uploads; the explore and weather pages are server-rendered with cached forecasts, so they have no public endpoint to limit. Owner payouts are not built yet, so there are no payout details to encrypt.
- **Rate limits** (`src/server/rate-limit.ts`). A fixed-window counter in Redis: one Lua script does `INCR`, sets `EXPIRE` on the first hit and returns the TTL, so concurrent requests can't race past the limit (50 parallel requests let exactly 10 through in `tests/hardening.ts`). Better Auth's limiter uses the same store through `customStorage`. Without Redis, or while it is down, counters fall back to process memory: limits never fail open. The client IP comes from `CLIENT_IP_HEADER`.
- **Accounts.** Password reset (`/forgot-password` → emailed link → `/reset-password`): the request answers the same for unknown addresses, sends at most 3 emails per account per 15 minutes on top of the per-IP limit, links expire after an hour, and a reset signs out every session. Sign-up sends an address-confirmation email; until confirmed, dashboards show a banner with *Resend*. `REQUIRE_EMAIL_VERIFICATION=1` blocks sign-in until then. Both emails follow the user's language.
- **Security headers** (`src/lib/security-headers.ts`, applied in `next.config.ts`). A Content Security Policy (`default-src 'self'`; images also from the media domain and map hosts; `frame-ancestors 'none'`; `object-src 'none'`; `form-action 'self'`; `upgrade-insecure-requests` on https), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (geolocation for the site only), COOP, and HSTS on https. Scripts still need `'unsafe-inline'` for Next's inline bootstrap; a nonce-based policy would make every page dynamic.
- **Observability.** `src/server/log.ts` writes JSON lines in production with secret- and contact-looking keys redacted and errors serialized. `src/instrumentation.ts` checks the configuration at start-up (refusing to start without `DATABASE_URL`, an https `APP_URL`, a 32+ character `AUTH_SECRET` or a `CRON_SECRET`) and logs every request error with its digest, which the localized error page shows as a reference code. `GET /api/health` (liveness) and `?ready=1` (database and Redis, 503 when down).
- **Media.** `MEDIA_DRIVER=s3` stores photos in any S3-compatible bucket through a small SigV4 client (`src/server/storage/s3.ts`, checked against the AWS SDK's signer in tests) and serves them from `MEDIA_PUBLIC_URL`.
- **SEO.** Canonical URLs and `hreflang` alternates (`en`, `mn-MN`, `zh-Hans`, `x-default`) on public pages, `noindex` on auth pages, dashboards and placeholders, `/sitemap.xml` (every public page and published stay in 3 languages, rebuilt hourly) and `/robots.txt`, plus a default 1200×630 social card. Next streams metadata to browsers; crawlers that can't run JavaScript get it in `<head>`.
- **Accessibility.** `tests/e2e/a11y.cjs` runs axe-core (WCAG 2.1 A/AA and best practices) on 56 page views: public pages, auth pages and all three dashboards, in 3 languages, light and dark, desktop and phone, plus a keyboard check. The fixes it led to:
  - Menu buttons keep their visible text in their accessible name.
  - Map pins start their label with the price they show.
  - A darker lavender `--secondary-ink` for small text.
  - Search results get a heading for their cards.
  - The stay page's facts are a valid `<dl>`.
  - Spot markers have 24 px targets.
- **Performance.** Lighthouse, mobile, with DevTools throttling: home 96, search 96, stay 94, explore 78 (MapLibre starts while the explore map is in view). The changes:
  - Dropping the Chinese web font (above).
  - Loading maps only when they come near the viewport (`deferUntilVisible`). Search on a phone no longer downloads MapLibre until the map is opened.
- **Deployment** (`DEPLOY.md`). A multi-stage `Dockerfile` (standalone output, non-root, health check, plus a `migrate` target), `docker-compose.prod.yml` (app, migrate, PostGIS, Redis, a cron caller) and GitHub Actions CI. CI runs lint, types and messages; the database and hardening tests; a production build with every browser suite; and an image build.

---

## 11. Build roadmap

| Phase | Deliverable |
|---|---|
| **1. Foundation** ✅ | Next.js scaffold, Tailwind + design tokens, dark mode, next-intl (EN/MN/ZH), layout shell, docker-compose (PostGIS + Redis), Drizzle schema and seed data |
| **2. Auth and roles** ✅ | Tourist and owner sign-up/login, role guards, empty dashboards |
| **3. Owner listings** ✅ | Listing wizard, per-language content, photo upload, room types, availability and rate calendar |
| **4. Discovery** ✅ | Search with filters, map/list view, property detail page |
| **5. Geo, spots and weather** ✅ | Explore page, geolocation and fallbacks, Overpass/Wikidata/curated spots, Open-Meteo widgets |
| **6. Booking and payments** ✅ | Holds, checkout, Stripe test mode, QPay sandbox, webhooks, confirmation emails, cancellations and refunds |
| **7. Post-stay** ✅ | Reviews, owner replies, KPIs, admin moderation |
| **8. Hardening** ✅ | E2E tests, accessibility and performance pass, monitoring, deployment |

## 12. Open decisions
1. **Payments**: where is the business entity registered? This, and whether Alipay and WeChat Pay accept MNT on the live account, decides whether to use Stripe or Alipay+/WeChat Pay directly alongside QPay.
2. **Commission model**: does GERSTAY take a % per booking (marketplace, with split payouts) or charge owners a subscription? This changes the payments and payouts design.
3. **Map budget**: MapTiler's free tier is enough to start; set a paid plan or self-hosted tiles before launch.
4. **Hosting region and data residency** requirements, if any.
