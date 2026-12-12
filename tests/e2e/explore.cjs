/**
 * Phase 5 end-to-end test: the explore page (overview, places, provinces,
 * "near me" with browser geolocation, radius, widened stays), weather cards
 * on explore and stay pages, and the forecast-unavailable fallback.
 *
 * Needs a freshly seeded database and the server started against the
 * Open-Meteo stand-in:
 *   npm run db:seed && npm run build && npm run start:test, then: npm run test:explore
 * The test starts the stand-in on port 4010 itself (or reuses one already
 * running there). The map needs WebGL, so Chromium runs with SwiftShader.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script, uses the preinstalled Playwright
const { chromium, devices } = require('playwright');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const openMeteo = require('./fixtures/open-meteo.cjs');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR; // optional: save screenshots here
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
const go = async (p, url) => {
  const res = await p.goto(url.startsWith('http') ? url : BASE + url);
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  return res;
};
const waitUrl = (p, re) => p.waitForURL(re, { timeout: 15000 }).then(() => true, () => false);
const weather = (p) => p.locator('[data-weather]:visible').first();
const weatherState = async (p) => {
  await p.locator('[data-weather]:visible').first().waitFor({ timeout: 15000 }).catch(() => {});
  return weather(p).getAttribute('data-weather').catch(() => null);
};
const heading = async (p) => ((await p.locator('h1:visible').first().textContent()) ?? '').trim();

(async () => {
  let fixture = null;
  try {
    fixture = await openMeteo.start(4010);
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e; // one is already running: use it
  }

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

  // ── Overview ─────────────────────────────────────────────────────
  const p = await newPage();
  await go(p, '/en/explore');
  check('overview has a heading', (await heading(p)) === 'Explore Mongolia');
  check('overview offers "Use my location"', (await p.getByRole('button', { name: 'Use my location' }).count()) === 1);
  check('overview explains location privacy', (await p.getByText('rounded to about 1 km').count()) >= 1);
  const chips = p.locator('#places ul a');
  const chipCount = await chips.count();
  check('featured places are listed', chipCount >= 5, `${chipCount} places`);
  await p.locator('.map-spot').first().waitFor({ timeout: 15000 }).catch(() => {});
  check('overview map shows spots', (await p.locator('.map-spot:visible').count()) >= chipCount);
  check('overview map shows stay pins', (await p.locator('.map-pin:visible').count()) >= 8);
  // The canvas must fill its box (it used to size itself before layout settled).
  const fill = await p.evaluate(() => {
    const c = document.querySelector('.maplibregl-canvas');
    const box = c?.closest('.maplibregl-map');
    return c && box ? c.getBoundingClientRect().width / box.getBoundingClientRect().width : 0;
  });
  check('overview map canvas fills its box', fill > 0.97, fill.toFixed(2));
  check('overview has no weather card', (await p.locator('[data-weather]:visible').count()) === 0);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/explore-en.png` });

  // ── A featured place ─────────────────────────────────────────────
  const firstName = ((await chips.first().textContent()) ?? '').trim();
  await chips.first().click();
  check('a place opens its own view', await waitUrl(p, /\/en\/explore\?spot=[0-9a-f-]{36}/));
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  check('place view is titled after the place', (await heading(p)) === `Around ${firstName}`, await heading(p));
  check('place view lists stays near it', (await p.getByRole('heading', { name: 'Stays near this spot' }).count()) === 1);
  check('place view shows the best season', (await p.getByText(/Best time to visit/).count()) === 1);
  check('place view links to OpenStreetMap', (await p.getByRole('link', { name: 'Open in OpenStreetMap' }).count()) === 1);
  check('place view shows its weather', (await weatherState(p)) === 'ok');
  check('weather card is titled after the place', ((await weather(p).textContent()) ?? '').includes(`Weather · ${firstName}`));

  // A nearby spot row leads to that spot.
  const row = p.locator('main section[aria-labelledby=spots-title] li a').first();
  if (await row.count()) {
    const before = p.url();
    await row.click();
    check('a nearby spot opens its view', await p.waitForURL((u) => u.href !== before && /spot=/.test(u.href), { timeout: 15000 }).then(() => true, () => false));
  } else check('a nearby spot opens its view', false, 'no nearby spots');

  // ── Unknown place ────────────────────────────────────────────────
  await go(p, '/en/explore?spot=00000000-0000-0000-0000-000000000000');
  check('unknown place falls back to the overview', (await heading(p)) === 'Explore Mongolia');
  check('unknown place says so', (await p.getByText("That place couldn't be found").count()) === 1);
  await go(p, '/en/explore?near=999,999');
  check('invalid coordinates fall back to the overview', (await heading(p)) === 'Explore Mongolia');

  // ── Province picker ──────────────────────────────────────────────
  await go(p, '/en/explore');
  await p.selectOption('#aimag', 'arkhangai');
  await p.getByRole('button', { name: 'Go', exact: true }).click();
  check('province picker opens that province', await waitUrl(p, /aimag=arkhangai/));
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  check('province view is titled after the province', /^Around Arkhangai/.test(await heading(p)), await heading(p));

  // ── Coordinates: stays, spots, weather, radius ───────────────────
  await go(p, '/en/explore?near=47.92,106.92');
  check('coordinates view is "Near you"', (await heading(p)) === 'Near you');
  const stayCards = p.locator('main section[aria-labelledby=stays-title] article:visible');
  const nearCount = await stayCards.count();
  check('stays near Ulaanbaatar are listed', nearCount >= 2, `${nearCount} stays`);
  const dists = (await p.locator('main section[aria-labelledby=stays-title] article:visible').allTextContents()).map((t) => {
    const m = t.match(/(\d+(?:[.,]\d+)?)\s*km/);
    return m ? Number(m[1].replace(',', '.')) : NaN;
  });
  check('stays show their distance', dists.every((d) => !Number.isNaN(d)), dists.join(', '));
  check('stays are sorted by distance', dists.every((d, i) => i === 0 || d >= dists[i - 1]));
  check('stays within the radius', dists.every((d) => d <= 200));
  check('nearby scenic spots are listed', (await p.locator('main section[aria-labelledby=spots-title] li').count()) >= 1);
  check('weather loads for the point', (await weatherState(p)) === 'ok');
  check('weather shows the current temperature', ((await p.getByTestId('weather-now').first().textContent()) ?? '').trim() === '18°');
  check('weather shows the condition', ((await weather(p).textContent()) ?? '').includes('Partly cloudy'));
  check('weather warns about a thunderstorm', (await weather(p).getByRole('note').count()) === 1);
  check('weather lists seven days', (await weather(p).locator('ol.divide-y li').count()) === 7);
  check('weather shows the next hours', (await weather(p).locator('ol.overflow-x-auto li').count()) >= 6);
  check('weather credits Open-Meteo', (await weather(p).getByRole('link', { name: /Open-Meteo/ }).count()) === 1);
  check('weather card is titled "Your location"', ((await weather(p).textContent()) ?? '').includes('Weather · Your location'));
  await p.locator('.map-you').first().waitFor({ timeout: 15000 }).catch(() => {});
  check('map marks your location', (await p.locator('.map-you:visible').count()) === 1);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/explore-near.png`, fullPage: true });

  await p.selectOption('#radius', '50');
  await p.getByRole('button', { name: 'Update' }).click();
  check('radius form keeps the point', await waitUrl(p, /near=47\.92%2C106\.92.*radius=50|radius=50.*near=47\.92%2C106\.92|near=47\.92,106\.92.*radius=50|radius=50.*near=47\.92,106\.92/));
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  const smaller = await stayCards.count();
  check('a smaller radius shows no more stays', smaller <= nearCount, `${smaller} ≤ ${nearCount}`);

  // ── Nothing within the radius: show the closest ──────────────────
  await go(p, '/en/explore?aimag=bayan_ulgii&radius=50');
  check('far from every stay, says so', (await p.getByText(/Nothing within 50/).count()) === 1);
  check('…and shows the closest stays', (await stayCards.count()) >= 1);

  // ── Forecast outage ──────────────────────────────────────────────
  await go(p, '/en/explore?near=44.00,105.00&radius=400');
  check('outage shows "forecast unavailable"', (await weatherState(p)) === 'unavailable');
  check('outage explains itself', (await p.getByText("The forecast isn't available right now").count()) === 1);
  check('outage leaves the rest of the page', (await heading(p)) === 'Near you');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/explore-outage.png` });

  // ── "Use my location" with browser geolocation ───────────────────
  const geo = await newPage({ geolocation: { latitude: 47.8123, longitude: 107.3456 }, permissions: ['geolocation'] });
  await go(geo, '/en/explore');
  await geo.getByRole('button', { name: 'Use my location' }).click();
  check('"Use my location" opens the rounded point', await waitUrl(geo, /near=47\.81(%2C|,)107\.35/), geo.url());
  await geo.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  check('…titled "Near you"', (await heading(geo)) === 'Near you');
  check('…with its weather', (await weatherState(geo)) === 'ok');

  // Arriving from the home page's "near me" link asks right away.
  await go(geo, '/en');
  const nearMe = geo.locator('a[href="/en/explore?locate=1"]:visible').first();
  check('home links "near me" to explore', (await nearMe.count()) === 1);
  await nearMe.click();
  check('"near me" locates without another click', await waitUrl(geo, /near=47\.81(%2C|,)107\.35/), geo.url());

  // Permission refused: explain and keep the page usable.
  const denied = await newPage({ permissions: [] });
  await go(denied, '/en/explore');
  await denied.getByRole('button', { name: 'Use my location' }).click();
  await denied.getByRole('alert').filter({ hasText: /Location access is off|couldn't find your location/ }).first().waitFor({ timeout: 15000 }).catch(() => {});
  check('refused location is explained', (await denied.getByText(/Location access is off|couldn't find your location/).count()) === 1);
  check('refused location stays on the overview', /\/en\/explore$/.test(denied.url()));

  // ── Stay page weather ────────────────────────────────────────────
  await go(p, '/en/stays/blue-pearl-lakeside-camp');
  check('stay page shows the weather', (await weatherState(p)) === 'ok');
  check('stay page weather is in the location section', ((await weather(p).textContent()) ?? '').includes('Weather'));

  // ── Other languages, dark mode and mobile ────────────────────────
  const mn = await newPage({ colorScheme: 'dark' });
  await go(mn, '/mn/explore?near=47.92,106.92');
  check('Mongolian view renders', (await heading(mn)) === 'Таны ойролцоо', await heading(mn));
  check('Mongolian weather loads', (await weatherState(mn)) === 'ok');
  check('Mongolian forecast says "Өнөөдөр"', ((await weather(mn).textContent()) ?? '').includes('Өнөөдөр'));
  if (SHOTS) await mn.screenshot({ path: `${SHOTS}/explore-mn-dark.png`, fullPage: true });

  const zh = await newPage();
  await go(zh, '/zh/explore');
  check('Chinese overview renders', (await heading(zh)).length > 0 && !/Explore/.test(await heading(zh)), await heading(zh));
  await zh.locator('#places ul a').first().click();
  check('Chinese place view opens', await waitUrl(zh, /\/zh\/explore\?spot=/));
  check('Chinese weather loads', (await weatherState(zh)) === 'ok');

  const phone = await newPage({ ...devices['iPhone 13'] });
  await go(phone, '/en/explore?near=47.92,106.92');
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('mobile view has no sideways scroll', overflow <= 0, `${overflow}px`);
  check('mobile view shows the weather', (await weatherState(phone)) === 'ok');
  if (SHOTS) await phone.screenshot({ path: `${SHOTS}/explore-mobile.png`, fullPage: true });
  await go(phone, '/en/stays/blue-pearl-lakeside-camp');
  await weatherState(phone);
  const stayOverflow = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('mobile stay page has no sideways scroll', stayOverflow <= 0, `${stayOverflow}px`);

  // Forecasts are cached per point, so only check what reached the stand-in.
  const loose = (fixture?.requests ?? []).filter((r) => !/latitude=-?\d+\.\d{1,2}(&|$)/.test(r) || !/longitude=-?\d+\.\d{1,2}(&|$)/.test(r));
  check('forecasts are asked for rounded points only', loose.length === 0, loose[0] ?? `${fixture?.requests.length ?? 0} requests`);
  check('no browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  await fixture?.close();
  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
