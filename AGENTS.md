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

