/**
 * Phase 4 end-to-end test: search (text, places, filters, dates, sort, map
 * area, mobile view), the stay page (quotes, reviews, JSON-LD, booking form),
 * favorites and host previews.
 *
 * Needs a freshly seeded database and a running server:
 *   npm run db:seed && npm start, then: npm run test:discovery
 * Signs in twice. The map needs WebGL, so Chromium runs with SwiftShader.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script, uses the preinstalled Playwright
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR; // optional: save screenshots here
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
const go = async (p, url) => {
  const res = await p.goto(url.startsWith('http') ? url : BASE + url);
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  return res;
};
const cards = (p) => p.locator('main article:visible');
const cardNames = async (p) => (await p.locator('main article:visible h3').allTextContents()).map((s) => s.trim());
const amounts = async (p) =>
  (await p.locator('main article:visible p.text-sm > span.font-bold').allTextContents()).map((s) => Number(s.replace(/[^\d]/g, '')));
const waitUrl = (p, re) => p.waitForURL(re, { timeout: 15000 }).then(() => true, () => false);
// Client navigations finish when the result count settles.
const settle = async (p) => {
  await p.waitForFunction(() => !document.querySelector('[aria-busy=true]'), null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(300);
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const track = (p) => {
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && !/401|403|404|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  };
  const newPage = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
    const p = await ctx.newPage();
    track(p);
    return p;
  };
  const signIn = async (p, email) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      await p.goto(`${BASE}/en/login`);
      await p.fill('#email', email);
      await p.fill('#password', 'gerstay-demo');
      await p.click('button[type=submit]');
      if (await waitUrl(p, /\/en\/(owner|admin|tourist)$/)) return;
      if (attempt === 1) throw new Error(`could not sign in as ${email}`);
      await p.waitForTimeout(61000); // login is rate limited to 5/min
    }
  };

  // ── Search: results and map ──────────────────────────────────────
  const p = await newPage();
  await go(p, '/en/search');
  const total = await cards(p).count();
  check('search lists every published stay', total >= 8, `${total} cards`);
  await p.locator('.map-pin').first().waitFor({ timeout: 15000 }).catch(() => {});
  check('map shows a price pin per result', (await p.locator('.map-pin').count()) === total);
  check('undated search suggests adding dates', (await p.getByText('Add dates to see real availability').count()) === 1);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/search-en.png` });

  // ── Text and place matching ──────────────────────────────────────
  await go(p, '/en/search?q=Gobi');
  check('"Gobi" finds the desert camp via its aimags', (await cardNames(p)).join() === 'Singing Dunes Desert Camp');
  check('place hint names the matched aimags', (await p.getByText(/in Ömnögovi/).count()) === 1);
  await go(p, `/en/search?q=${encodeURIComponent('Хөвсгөл')}`);
  check('Mongolian place name matches', (await cardNames(p)).join() === 'Blue Pearl Lakeside Camp');
  await go(p, '/en/search?q=khovsgol');
  check('unaccented spelling matches', (await cardNames(p)).join() === 'Blue Pearl Lakeside Camp');
  await go(p, '/en/search?q=zzzqqq');
  check('no match shows an empty state', (await p.getByText('No stays match').count()) === 1);
  check('empty state offers a way out', (await p.getByRole('link', { name: 'Search everywhere' }).count()) === 1);

  // ── Filters apply as they change, and clear ─────────────────────
  await go(p, '/en/search');
  await p.locator('aside label:has(input[name=type][value=hotel])').click();
  check('ticking a type applies at once', await waitUrl(p, /type=hotel/));
  await settle(p);
  check('type filter narrows results', (await cardNames(p)).join() === 'Tuul River Boutique Hotel');
  await p.locator('aside').getByRole('link', { name: 'Clear filters' }).click();
  await waitUrl(p, (u) => !u.search.includes('type='));
  await settle(p);
  check('clear filters restores results', (await cards(p).count()) === total);
  check('clear filters unticks the box', !(await p.locator('aside input[name=type][value=hotel]').isChecked()));

  await p.fill('aside input[name=priceMax]', '150000');
  await p.locator('aside').getByRole('button', { name: 'Apply' }).click();
  await waitUrl(p, /priceMax=150000/);
  await settle(p);
  const capped = await amounts(p);
  check('max price filter', capped.length > 0 && capped.every((n) => n <= 150000), capped.join(','));
  check('URL drops empty fields', !p.url().includes('priceMin=') && !p.url().includes('q='));

  await go(p, '/en/search');
  await p.selectOption('select[name=sort]', 'price_asc');
  await waitUrl(p, /sort=price_asc/);
  await settle(p);
  const sorted = await amounts(p);
  check('sort by price ascending', sorted.every((n, i) => i === 0 || sorted[i - 1] <= n), sorted.join(','));

  // ── Dates ────────────────────────────────────────────────────────
  await go(p, '/en/search?checkIn=2027-01-10&checkOut=2027-01-12&guests=2');
  const winter = await cardNames(p);
  check('winter dates hide seasonal camps', winter.length === 4 && !winter.includes('Blue Pearl Lakeside Camp'), winter.join(', '));
  check('dated results show the total', (await p.locator('main article:visible').first().getByText(/total · 2 nights/).count()) === 1);
  await go(p, '/en/search?checkIn=2026-01-01&checkOut=2026-01-03');
  check('past dates are explained, not applied', (await p.getByText('Those dates have passed').count()) === 1 && (await cards(p).count()) === total);
  await go(p, '/en/search?guests=12');
  check('large groups get multi-room prices', (await p.getByText(/rooms for 12 guests/).count()) > 0);

  // ── Map: search this area ───────────────────────────────────────
  await go(p, '/en/search');
  const map = p.locator('[data-view=map] .maplibregl-canvas');
  await map.waitFor({ timeout: 15000 });
  const box = await map.boundingBox();
  // Start on empty map (not a pin) and pan the results partly out of view.
  await p.mouse.move(box.x + 80, box.y + 300);
  await p.mouse.down();
  await p.mouse.move(box.x + 330, box.y + 200, { steps: 10 });
  await p.mouse.up();
  const areaBtn = p.getByRole('button', { name: 'Search this area' });
  check('dragging the map offers "Search this area"', await areaBtn.waitFor({ timeout: 5000 }).then(() => true, () => false));
  await areaBtn.click().catch(() => {});
  check('area search adds bbox to the URL', await waitUrl(p, /bbox=/));
  await settle(p);
  const inArea = await cards(p).count();
  check('area search narrows results', inArea < total, `${inArea} of ${total}`);
  check('area notice can be cleared', (await p.getByRole('link', { name: 'Search all of Mongolia' }).count()) >= 1);

  // ── Card ↔ pin hover ─────────────────────────────────────────────
  await go(p, '/en/search');
  await p.locator('.map-pin').first().waitFor({ timeout: 15000 }).catch(() => {});
  await cards(p).first().hover();
  check('hovering a card highlights its pin', (await p.locator('.map-pin[data-active]').count()) === 1);

  // ── Mobile list/map toggle ───────────────────────────────────────
  const m = await newPage({ ...devices['iPhone 13'] });
  await go(m, '/en/search');
  check('mobile shows the list first', (await cards(m).count()) > 0 && !(await m.locator('[data-view=map]').isVisible()));
  await m.getByRole('button', { name: 'Show map' }).click();
  check('mobile map toggle shows the map', await m.locator('[data-view=map]').isVisible());
  check('…and hides the list', !(await m.locator('[data-view=list]').isVisible()));
  if (SHOTS) await m.screenshot({ path: `${SHOTS}/search-mobile-map.png` });
  await m.getByRole('button', { name: 'Show list' }).click();
  await m.getByRole('button', { name: 'Filters' }).click();
  check('mobile filters open as a sheet', await m.locator('aside[aria-label=Filters]').isVisible());
  await m.keyboard.press('Escape');
  check('Escape closes the filter sheet', !(await m.locator('aside[aria-label=Filters]').isVisible()));
  await m.context().close();

  // ── Other locales hydrate cleanly ───────────────────────────────
  const before = errors.length;
  await go(p, '/mn/search?checkIn=2027-07-10&checkOut=2027-07-12');
  await go(p, '/zh/search');
  await go(p, '/mn/stays/blue-pearl-lakeside-camp?checkIn=2027-07-10&checkOut=2027-07-12');
  await p.waitForTimeout(1000);
  check('mn/zh pages hydrate without errors', errors.length === before, errors.slice(before).join(' | '));

  // ── Stay page ────────────────────────────────────────────────────
  await go(p, '/en/search?checkIn=2027-07-10&checkOut=2027-07-13&guests=6');
  await p.locator('main article:visible a', { hasText: 'Blue Pearl Lakeside Camp' }).click();
  check('result links carry dates to the stay', await waitUrl(p, /\/en\/stays\/blue-pearl-lakeside-camp\?checkIn=2027-07-10&checkOut=2027-07-13&guests=6/));
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  check('stay page heading', (await p.locator('h1:visible').textContent()) === 'Blue Pearl Lakeside Camp');
  const statuses = await p.locator('li[data-room]').evaluateAll((els) => els.map((e) => e.dataset.status));
  check('summer quotes are available', statuses.length === 2 && statuses.every((s) => s === 'available'), statuses.join());
  check('booking box shows the best total', (await p.locator('aside').getByText('₮864,000').count()) === 1);
  check('multi-room quote explains rooms', (await p.locator('li[data-room]').getByText('2 rooms for 6 guests').count()) === 1);
  check('reviews are listed', (await p.locator('#reviews li').count()) >= 2);
  check('nearby spots are listed', (await p.getByText('Lake Khövsgöl').count()) >= 1);
  const ld = JSON.parse((await p.locator('script[type="application/ld+json"]').textContent()) ?? '{}');
  check('JSON-LD describes the stay', ld.name === 'Blue Pearl Lakeside Camp' && ld.aggregateRating?.reviewCount === 2);
  const reserveHref = (await p.locator('[data-testid=reserve-best]').getAttribute('href').catch(() => null)) ?? '';
  check('reserve links to the booking form with the dates', /^\/en\/book\/blue-pearl-lakeside-camp\?room=[0-9a-f-]{36}&checkIn=2027-07-10&checkOut=2027-07-13&guests=6/.test(reserveHref), reserveHref);
  await p.locator('#location').scrollIntoViewIfNeeded(); // the map loads only near the viewport
  await p.locator('#location .maplibregl-canvas').waitFor({ timeout: 15000 }).then(() => {}, () => {});
  check('stay map renders', (await p.locator('#location .map-home').count()) === 1);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/stay-en.png`, fullPage: true });

  await p.fill('aside input[name=checkIn]', '2027-01-10');
  await p.fill('aside input[name=checkOut]', '2027-01-12');
  await p.locator('aside').getByRole('button', { name: 'Check availability' }).click();
  await waitUrl(p, /checkIn=2027-01-10/);
  await p.locator('li[data-status=offSeason]').first().waitFor({ timeout: 10000 }).catch(() => {});
  check('winter dates show "closed for the season"', (await p.locator('li[data-status=offSeason]').count()) === 2);
  check('…and that nothing is available', (await p.getByText('No rooms are available for these dates').count()) === 1);

  // 30 guests: 8 lakeview gers (4 each) fit, 4 family gers (6 each) don't.
  await go(p, '/en/stays/blue-pearl-lakeside-camp?guests=30&checkIn=2027-07-10&checkOut=2027-07-11');
  check('too many guests is explained', (await p.locator('li[data-status=tooManyGuests]').count()) === 1);
  await go(p, '/en/stays/no-such-stay');
  check('unknown stay shows not found', (await p.getByText('Lost on the steppe').count()) >= 1);

  // ── Favorites ────────────────────────────────────────────────────
  await go(p, '/en/stays/karakorum-heritage-guesthouse');
  const saveLink = p.locator('main header').getByRole('link', { name: 'Save' });
  check('signed-out Save asks to log in', (await saveLink.getAttribute('href'))?.includes('/en/login?next=%2Fstays%2Fkarakorum-heritage-guesthouse'));

  const tourist = await newPage();
  await signIn(tourist, 'traveller@example.com');
  await go(tourist, '/en/stays/karakorum-heritage-guesthouse');
  const fav = tourist.locator('main header button[aria-pressed]');
  const wasSaved = (await fav.getAttribute('aria-pressed')) === 'true';
  if (wasSaved) {
    await fav.click();
    await tourist.waitForTimeout(800);
  }
  await fav.click();
  await tourist.waitForFunction(() => document.querySelector('main header button[aria-pressed]')?.getAttribute('aria-pressed') === 'true');
  await tourist.waitForTimeout(800);
  await go(tourist, '/en/stays/karakorum-heritage-guesthouse');
  check('saving a stay persists', (await fav.getAttribute('aria-pressed')) === 'true');
  await go(tourist, '/en/tourist/favorites');
  check('saved stay appears in favorites', (await tourist.getByText('Karakorum Heritage Guesthouse').count()) >= 1);
  await go(tourist, '/en/stays/karakorum-heritage-guesthouse');
  await fav.click();
  await tourist.waitForTimeout(800);
  await go(tourist, '/en/stays/karakorum-heritage-guesthouse');
  check('unsaving persists', (await fav.getAttribute('aria-pressed')) === 'false');
  await tourist.context().close();

  // ── Host preview of a draft ─────────────────────────────────────
  const host = await newPage();
  await signIn(host, 'bat.host@example.com');
  await go(host, '/en/owner/properties/new');
  await host.locator('label:has(input[value=lodge])').click();
  await host.fill('#name', 'Preview Pine Lodge');
  await host.selectOption('#aimag', 'tuv');
  await host.click('button[type=submit]');
  await waitUrl(host, /\/en\/owner\/properties\/[0-9a-f-]{36}$/);
  await host.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  const preview = host.locator('main header').getByRole('link', { name: 'Preview' });
  const previewHref = await preview.getAttribute('href');
  await preview.click();
  await waitUrl(host, /\/en\/stays\/preview-pine-lodge-/);
  await host.locator('h1:visible').waitFor();
  check('host can preview a draft', (await host.locator('h1:visible').textContent()) === 'Preview Pine Lodge');
  check('preview is labelled', (await host.getByText(/guests can't see this listing yet/).count()) === 1);
  check('preview has no JSON-LD', (await host.locator('script[type="application/ld+json"]').count()) === 0);
  await go(p, previewHref);
  check('guests cannot open a draft', (await p.getByText('Lost on the steppe').count()) >= 1 && (await p.getByText('Preview Pine Lodge').count()) === 0);
  await go(p, '/en/search?q=Preview%20Pine');
  check('drafts stay out of search', (await cards(p).count()) === 0);
  // Clean up the draft.
  await host.goBack();
  await host.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  host.once('dialog', (d) => d.accept());
  await host.getByRole('button', { name: 'Delete' }).click().catch(() => {});
  await waitUrl(host, /\/en\/owner\/properties$/);

  check('no unexpected browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();

  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(results.join('\n'));
  console.error(err);
  process.exit(1);
});
