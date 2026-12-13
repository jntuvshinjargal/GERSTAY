<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## GERSTAY project notes

- Read `docs/ARCHITECTURE.md` for the design and `README.md` for setup. Run `npm run check` and `npm run build` before calling work done.
- Cache Components gotchas found so far:
  - In `src/i18n/request.ts`, never destructure `requestLocale` from the params. It is a lazy getter that reads `headers()`, which makes every page dynamic.
  - Client components in the shared header must not call `usePathname`/`useParams`/`useSearchParams` during render. On dynamic routes this blocks prerendering, so read `window.location` in event handlers instead.
  - Visited routes stay mounted but hidden (React Activity). In Playwright, query `:visible` elements.
- Every UI string goes in all of `messages/{en,mn,zh}.json`.
- Don't format dates, months or money with `Intl`/`useFormatter` in client components. Some browsers (including the bundled Chromium) lack Mongolian data, which breaks hydration on `/mn`. Format on the server and pass strings (see `src/server/queries/format.ts` and the calendar page).
- Forms whose action is a Server Action render hidden inputs first, so `first:` variants miss the first visible child. Use `first-of-type:`.
- Listing reads and writes go through `getEditableProperty()` / the actions in `src/server/actions/listings.ts`. Validate ids with zod before SQL. Photo uploads stay in the Route Handler (1 MB action body limit).
- `notFound()` inside streamed dashboard pages renders the 404 UI with HTTP 200. Assert on the content, not the status.
- Auth (Better Auth): every dashboard page calls `requireRole()` and every Server Action calls `getCurrentUser()`. The proxy only checks that a session cookie exists. Never let sign-up input set `role`.
- Session reads (`getCurrentUser`) read request headers, so render them inside `<Suspense>` (see `HeaderAuth` and `DashboardShell`).
- Search state lives in the URL. Parse it with `parseSearchParams` and build links with `toSearchQuery` (`src/lib/search/params.ts`). Keep `searchStays` (list) and `getRoomQuotes` (stay page) in agreement on what is bookable.
- MapLibre code must only run in the browser: import map components through their `*-lazy.tsx` wrappers (`next/dynamic`, `ssr: false`). Headless Chromium needs `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` for WebGL (see `tests/e2e/discovery.cjs`).
- Reading the clock (`new Date()`, `todayInMongolia()`) in a page is only allowed after request-time data such as `await searchParams`, or the prerender fails.
- `npm run test:smoke` (auth), `npm run test:listings` (listing editor and admin), `npm run test:discovery` (search and stay pages) and `npm run test:explore` (explore and weather; needs `npm run start:test`) run against a running, freshly seeded server. The first three sign in several times. The login limit is 5/min, so leave a minute between them.
- Functions with `"use cache"` must not throw for expected failures (errors are serialized): return `{ ok: false }` and pick a short `cacheLife` for it, as `fetchForecast` does in `src/server/weather/index.ts`.
- Never log or store visitor coordinates. Round them with `coarse()` / `roundCoord()` (2 decimals) before they reach a URL or an outside API.
- Grids that switch to columns at `lg:` need `grid-cols-[minmax(0,1fr)]` on mobile, or wide children (the forecast strip, maps) stretch the page sideways.

- Booking state changes (holds, confirm, expire, cancel) go through `src/server/booking/core.ts` so the `inventory_days` counters stay consistent; run `npm run test:holds` after touching it. Never mark a booking paid from webhook or callback data alone: call `syncPayment()`, which asks the provider.
- `src/server/booking/core.ts` must not import from `next/*` (the holds test runs it under plain `tsx --conditions=react-server`).
- After sign-in or sign-up, navigate with a full page load (`window.location.assign`), not `router.replace`: the client router can hold a prefetch of the target made while signed out, which redirects back to the login page in a loop.
- Forms that submit through `onSubmit` + `fetch` (the auth forms) need `method="post"` and a submit button disabled until hydration (`useHydrated()`), or an early click submits natively and puts the fields in the URL.
- React 19 resets a form after its Server Action returns. Return the typed values in the action state and use them as `defaultValue`s when validation fails (see `reserveAction`).
- `pattern` attributes are compiled with the regex `v` flag: escape `(`, `)` and `-` inside character classes.
- Reseed (`npm run db:seed`) between browser suites: `test:listings` leaves listings behind that change `test:discovery`'s search results, and `test:booking` leaves bookings in July of next year.
- `npm run test:booking` runs against `npm run start:test` and a freshly seeded database; it starts (or reuses) the payment sandbox on 4020 and the Open-Meteo stand-in on 4010. Stop the server with its `next-server` process: killing the `npm`/`next start` wrapper leaves it serving the old build.
- Review state changes (create, reply, report, moderate, no-show) go through `src/server/reviews/core.ts`, which keeps `properties.avg_rating`/`review_count` in step with published reviews; run `npm run test:reviews` after touching it. Public queries must filter `status = 'published'`.
- Emails pick the recipient's locale with `getTranslations({ locale, namespace })`; `src/i18n/request.ts` must keep honouring `params.locale`, or emails sent from a Server Action come out in the language of the page that triggered them.
- Chart and KPI strings (months, money, percentages) are formatted on the server and passed to client components as strings: browsers ship different Intl data for Mongolian.
- `npm run test:e2e:reviews` signs in five times (the whole minute's login allowance) and changes reviews, bookings and ratings: reseed before and after it.
- Postgres `date` columns come back from raw `sql` as `Date` unless cast (`::text`); use `to_json(ts)#>>'{}'` for ISO timestamps. Pass id lists as an array literal (`${`{${ids.join(",")}}`}::uuid[]`), not a JS array, which Drizzle expands into a tuple.
- Log on the server with `log.info/warn/error("area.event", fields)` from `src/server/log.ts`, never `console`. It redacts secret- and contact-looking keys; still never pass coordinates, tokens or message bodies.
- A new third-party host (tiles, fonts, scripts, images) must be added to the CSP in `src/lib/security-headers.ts` (or `CSP_MAP_HOSTS`). `next.config.ts` `headers()` and `images` are evaluated at build time, so their env vars are build-time settings.
- Rate-limit new write endpoints with `allow(action, who)` from `src/server/rate-limit.ts` (add the rule to `limits`). It uses Redis when `REDIS_URL` is set and falls back to memory; `npm run test:hardening` needs Redis running.
- A page that reads `searchParams` must do so inside `<Suspense>` (move the read into a child component), or the build fails with "uncached or runtime data during prerendering" (see `reset-password/page.tsx`).
- Public pages set `alternates: alternates(path, locale)` from `src/lib/seo.ts`; private ones set `robots: noIndex` and get a `Disallow` in `src/app/robots.ts`. A page that sets its own `openGraph` must spread `siteOpenGraph(locale)` first, because it replaces the layout's object.
- Run `npm run test:a11y` after UI changes. Keep visible text inside accessible names (use an `sr-only` label in the content, not an `aria-label` that drops it), and use `text-secondary-ink` for small lavender text (`text-secondary` fails contrast on tinted fills).
- Map wrappers (`*-map-lazy.tsx`) use `deferUntilVisible()`, so MapLibre loads only near the viewport. A test that needs a map must scroll it into view (the search map is visible at 1280 px wide; on phones it loads after the Map toggle).
- `npm run test:e2e:all` runs every suite with reseeds and login-limit pauses; CI runs the same script.
