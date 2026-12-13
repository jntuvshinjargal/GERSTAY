/**
 * Phase 8 accessibility audit: runs axe-core (WCAG 2.1 A and AA rules) on the
 * public pages, the auth pages and the three dashboards, in all three
 * languages and in light and dark mode, plus a keyboard check (skip link and
 * visible focus). Any violation fails the run and is listed with its targets.
 *
 * Needs a freshly seeded database and the server started for tests:
 *   npm run db:seed && npm run build && npm run start:test, then: npm run test:a11y
 * It signs in three times; leave a minute after another suite that signs in.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script, uses the preinstalled Playwright
const { chromium } = require('playwright');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const fs = require('node:fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const path = require('node:path');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const postgres = require('postgres').default;

const ROOT = path.resolve(__dirname, '../..');
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const PASSWORD = 'gerstay-demo';
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const ONLY = process.env.A11Y_ONLY; // optional: substring of the page paths to audit

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  for (const f of ['.env.local', '.env']) {
    const file = path.join(ROOT, f);
    if (!fs.existsSync(file)) continue;
    const m = fs.readFileSync(file, 'utf8').match(/^DATABASE_URL=["']?([^"'\n]+)/m);
    if (m) return m[1];
  }
  throw new Error('DATABASE_URL is not set (and not found in .env.local)');
}

const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '\n        ' + extra : ''}`);

(async () => {
  const sql = postgres(databaseUrl(), { max: 2, onnotice: () => {} });
  const slug = (await sql`SELECT slug FROM properties WHERE status = 'published' ORDER BY avg_rating DESC NULLS LAST, slug LIMIT 1`)[0].slug;
  const ownerProperty = (
    await sql`SELECT p.id FROM properties p JOIN users u ON u.id = p.owner_id WHERE u.email = 'oyunaa.host@example.com' ORDER BY p.created_at LIMIT 1`
  )[0].id;
  const tripCode = (
    await sql`SELECT b.code FROM bookings b JOIN users u ON u.id = b.tourist_id WHERE u.email = 'traveller@example.com' ORDER BY b.check_in DESC LIMIT 1`
  )[0]?.code;
  await sql.end();

  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const contexts = {};
  const context = async (who, scheme) => {
    const key = `${who}:${scheme}`;
    if (contexts[key]) return contexts[key];
    const base = who === 'visitor' ? null : contexts[`${who}:light`];
    const ctx = await browser.newContext({
      // "mobile" is the light scheme on a phone-sized screen (menus and panels differ there).
      viewport: scheme === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 },
      ...(scheme === 'mobile' ? { isMobile: true, hasTouch: true } : {}),
      colorScheme: scheme === 'dark' ? 'dark' : 'light',
      ...(base ? { storageState: await base.storageState() } : {}),
    });
    if (who !== 'visitor' && !base) {
      const p = await ctx.newPage();
      await p.goto(`${BASE}/en/login`);
      await p.waitForLoadState('networkidle').catch(() => {});
      await p.fill('#email', who);
      await p.fill('#password', PASSWORD);
      await p.click('button[type=submit]');
      await p.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 15000 });
      await p.close();
    }
    contexts[key] = ctx;
    return ctx;
  };

  async function audit(who, scheme, url) {
    if (ONLY && !url.includes(ONLY)) return;
    const ctx = await context(who, scheme);
    const p = await ctx.newPage();
    await p.goto(BASE + url);
    await p.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(400); // let entrance transitions settle before colour checks
    await p.addScriptTag({ content: AXE });
    const res = await p.evaluate(async () => {
      // Hidden React Activity trees are not shown to anyone; audit what is on screen.
      const r = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
        rules: { region: { enabled: true } },
      });
      return r.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')}${n.any[0]?.message ? ' (' + n.any[0].message.slice(0, 140) + ')' : ''}`),
        count: v.nodes.length,
      }));
    });
    const label = `${url} [${scheme}${who === 'visitor' ? '' : ', ' + who.split('@')[0]}]`;
    check(label, res.length === 0, res.map((v) => `${v.impact} ${v.id} ×${v.count}: ${v.help}\n          ${v.nodes.join('\n          ')}`).join('\n        '));
    await p.close();
  }

  // ── Public and auth pages ─────────────────────────────────────────
  const publicPages = [
    '/en',
    '/en/search',
    '/en/search?view=map',
    `/en/stays/${slug}`,
    `/en/stays/${slug}/reviews`,
    '/en/explore?lat=47.92&lng=106.92',
    '/en/login',
    '/en/signup',
    '/en/signup/owner',
    '/en/forgot-password',
    '/en/reset-password?token=abcdefgh12345678',
    '/en/about',
    '/en/no-such-page',
  ];
  for (const url of publicPages) await audit('visitor', 'light', url);
  for (const url of ['/en', '/en/search', `/en/stays/${slug}`, '/en/explore?lat=47.92&lng=106.92', '/en/login'])
    await audit('visitor', 'dark', url);
  for (const url of ['/en', '/en/search', `/en/stays/${slug}`, '/mn/explore?lat=47.92&lng=106.92']) await audit('visitor', 'mobile', url);
  for (const l of ['mn', 'zh'])
    for (const url of [`/${l}`, `/${l}/search`, `/${l}/stays/${slug}`, `/${l}/signup`]) await audit('visitor', l === 'zh' ? 'dark' : 'light', url);

  // ── Dashboards ────────────────────────────────────────────────────
  const tourist = 'traveller@example.com';
  for (const url of ['/en/tourist', '/en/tourist/trips', ...(tripCode ? [`/en/tourist/trips/${tripCode}`] : []), '/en/tourist/reviews', '/en/tourist/favorites'])
    await audit(tourist, 'light', url);
  await audit(tourist, 'dark', '/en/tourist/trips');
  await audit(tourist, 'mobile', '/en/tourist/trips');
  await audit(tourist, 'light', '/mn/tourist/reviews');

  const owner = 'oyunaa.host@example.com';
  for (const url of [
    '/en/owner',
    '/en/owner/properties',
    '/en/owner/properties/new',
    `/en/owner/properties/${ownerProperty}`,
    `/en/owner/properties/${ownerProperty}/photos`,
    `/en/owner/properties/${ownerProperty}/rooms`,
    '/en/owner/bookings',
    '/en/owner/calendar',
    '/en/owner/reviews',
  ])
    await audit(owner, 'light', url);
  await audit(owner, 'dark', '/en/owner');
  await audit(owner, 'dark', '/zh/owner/reviews');

  const admin = 'admin@example.com';
  for (const url of ['/en/admin', '/en/admin/listings', '/en/admin/hosts', '/en/admin/reviews']) await audit(admin, 'light', url);
  await audit(admin, 'dark', '/en/admin/reviews');

  // ── Keyboard: skip link first, focus always visible ───────────────
  if (!ONLY) {
    const kb = await (await context('visitor', 'light')).newPage();
    await kb.goto(`${BASE}/en/search`);
    await kb.waitForLoadState('networkidle').catch(() => {});
    await kb.keyboard.press('Tab');
    const first = await kb.evaluate(() => ({ text: document.activeElement?.textContent?.trim(), href: document.activeElement?.getAttribute('href') }));
    check('first Tab reaches the "skip to content" link', /^#/.test(first.href ?? ''), JSON.stringify(first));
    let unfocusable = 0;
    for (let i = 0; i < 25; i++) {
      await kb.keyboard.press('Tab');
      const visible = await kb.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return true;
        const s = getComputedStyle(el);
        return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 || s.boxShadow !== 'none';
      });
      if (!visible) unfocusable++;
    }
    check('focus is visible on the first 25 tab stops', unfocusable === 0, `${unfocusable} without a focus style`);
  }

  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
