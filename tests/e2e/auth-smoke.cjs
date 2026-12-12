/**
 * Phase 2 smoke test: auth, role guards and dashboards in a real browser.
 * Needs a seeded database and a running server: npm run db:seed && npm start,
 * then: node tests/e2e/auth-smoke.cjs  (the last step trips the login rate limit for 60s)
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script, uses the preinstalled Playwright
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const results = [];
const check = (name, ok, extra = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); };
const h1 = (p) => p.locator('h1:visible').first().textContent();

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...opts });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && !/401|429|Failed to load resource/.test(m.text()) && errors.push(m.text()));
    return p;
  };

  // 1. Guard + login with next
  let p = await newPage();
  await p.goto(`${BASE}/en/tourist/trips`);
  check('signed-out /tourist/trips → login with next', /\/en\/login\?next=%2Fen%2Ftourist%2Ftrips/.test(p.url()), p.url());
  await p.fill('#email', 'traveller@example.com');
  await p.fill('#password', 'wrong-password');
  await p.click('button[type=submit]');
  await p.locator('form [role=alert]').waitFor();
  const wrongMsg = await p.locator('form [role=alert]').textContent();
  check('wrong password shows error', wrongMsg.includes("don't match"), wrongMsg);
  await p.fill('#password', 'gerstay-demo');
  await p.click('button[type=submit]');
  await p.waitForURL('**/en/tourist/trips');
  await p.waitForLoadState('networkidle');
  check('login returns to next page', (await h1(p)) === 'Trips');
  check('trips list shows seeded stays', (await p.locator('main li:visible').count()) >= 3);
  await p.goto(`${BASE}/en/tourist`);
  check('tourist overview greeting', (await h1(p)).startsWith('Welcome back, Demo'));
  check('header shows account menu', await p.getByRole('button', { name: 'Account menu' }).isVisible());
  await p.goto(`${BASE}/en/owner`);
  await p.waitForURL('**/en/tourist');
  check('tourist blocked from /owner (sent to /tourist)', p.url().endsWith('/en/tourist'));
  await p.goto(`${BASE}/en/login`);
  await p.waitForURL('**/en/tourist', { timeout: 10000 }).catch(() => {});
  check('signed-in /login redirects to dashboard', p.url().endsWith('/en/tourist'), p.url());
  await p.getByRole('button', { name: 'Account menu' }).click();
  await p.getByRole('menuitem', { name: 'Sign out' }).click();
  await p.waitForURL(`${BASE}/en`);
  await p.getByRole('link', { name: 'Log in' }).first().waitFor();
  check('sign out returns home as guest', true);
  await p.context().close();

  // 2. New tourist signs up, then upgrades to host
  const email = `new.${Date.now()}@example.com`;
  p = await newPage();
  await p.goto(`${BASE}/en/signup`);
  await p.fill('#name', 'Nomin Test');
  await p.fill('#email', email);
  await p.fill('#password', 'short');
  await p.fill('#password', 'steppe-sky-2026');
  await p.click('button[type=submit]');
  await p.waitForURL('**/en/tourist');
  await p.waitForLoadState('networkidle');
  check('new tourist lands on dashboard', (await h1(p)).includes('Nomin'));
  check('empty upcoming state', await p.getByText('No trips planned yet').isVisible());
  await p.getByRole('button', { name: 'Account menu' }).click();
  await p.getByRole('menuitem', { name: 'Become a host' }).click();
  await p.waitForURL('**/en/signup/owner');
  await p.getByText('Signed in as Nomin Test').waitFor();
  check('upgrade form recognises signed-in tourist', true);
  await p.fill('#businessName', 'Nomin Ger Camp');
  await p.click('button[type=submit]');
  await p.waitForURL('**/en/owner');
  await p.waitForLoadState('networkidle');
  check('upgraded tourist reaches host dashboard', (await h1(p)) === 'Nomin Ger Camp');
  check('pending verification banner', await p.getByText('Your host account is being verified').isVisible());
  await p.context().close();

  // 3. New visitor host sign-up in Mongolian, dark mode
  p = await newPage({ colorScheme: 'dark' });
  await p.goto(`${BASE}/mn/signup/owner`);
  await p.locator('#businessName').waitFor();
  await p.fill('#name', 'Ганбаатар');
  await p.fill('#email', `host.${Date.now()}@example.com`);
  await p.fill('#password', 'altai-mountain');
  await p.fill('#businessName', 'Алтай Аялал ХХК');
  await p.fill('#phone', '+976 9911 2233');
  await p.click('button[type=submit]');
  await p.waitForURL('**/mn/owner');
  await p.waitForLoadState('networkidle');
  check('mn host signup → /mn/owner', (await h1(p)) === 'Алтай Аялал ХХК');
  await p.context().close();

  // 4. Seeded host with listings (dark, mn)
  p = await newPage({ colorScheme: 'dark' });
  await p.goto(`${BASE}/mn/login`);
  await p.fill('#email', 'bat.host@example.com');
  await p.fill('#password', 'gerstay-demo');
  await p.click('button[type=submit]');
  await p.waitForURL('**/mn/owner');
  await p.waitForLoadState('networkidle');
  check('seeded host sees their listings', (await p.locator('tbody tr:visible').count()) >= 4);
  await p.goto(`${BASE}/mn/owner/reviews`);
  check('owner placeholder section renders', (await h1(p)) === 'Сэтгэгдлүүд');
  await p.goto(`${BASE}/mn/owner/calendar`);
  await p.locator('h1:visible').first().waitFor();
  check('owner calendar picker renders (phase 3)', (await h1(p)) === 'Сул байдал ба үнэ');
  await p.goto(`${BASE}/mn/owner/nope`);
  check('unknown owner section 404s', (await h1(p)) === 'Тал хээрт төөрчихлөө');
  await p.goto(`${BASE}/mn/admin`);
  await p.waitForURL('**/mn/owner');
  check('owner blocked from /admin', p.url().endsWith('/mn/owner'));
  await p.context().close();

  // 5. Admin
  p = await newPage();
  await p.goto(`${BASE}/zh/login`);
  await p.fill('#email', 'admin@example.com');
  await p.fill('#password', 'gerstay-demo');
  await p.click('button[type=submit]');
  await p.waitForURL('**/zh/admin');
  await p.waitForLoadState('networkidle');
  const pending = await p.locator('section:has(h2) li:visible').count();
  check('admin sees pending hosts', pending >= 2, `${pending} pending`);
  await p.goto(`${BASE}/zh/owner`);
  check('admin can open host area', p.url().endsWith('/zh/owner'));
  await p.context().close();

  // 6. Mobile menu when signed in
  p = await newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(`${BASE}/en/login`);
  await p.fill('#email', 'traveller@example.com');
  await p.fill('#password', 'gerstay-demo');
  await p.click('button[type=submit]');
  await p.waitForURL('**/en/tourist');
  await p.getByRole('button', { name: 'Open menu' }).click();
  check('mobile menu shows dashboard + sign out', await p.locator('#mobile-nav').getByRole('button', { name: 'Sign out' }).isVisible());
  await p.context().close();

  // 7. Rate limit (last: blocks this IP for 60s)
  p = await newPage();
  await p.goto(`${BASE}/en/login`);
  let limited = false;
  for (let i = 0; i < 7 && !limited; i++) {
    await p.fill('#email', 'traveller@example.com');
    await p.fill('#password', `nope-${i}-xxxx`);
    await p.click('button[type=submit]');
    await p.locator('form [role=alert]').waitFor();
    await p.waitForFunction(() => !document.querySelector('button[type=submit][aria-busy=true]'));
    limited = (await p.locator('form [role=alert]').textContent()).includes('Too many attempts');
  }
  check('login is rate limited', limited);
  await p.context().close();

  console.log(results.join('\n'));
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((e) => { console.log(results.join('\n')); console.error(e); process.exit(1); });
