/**
 * Phase 8 end-to-end test: production hardening.
 *
 * Covers the security headers and Content Security Policy (no violations on
 * the main public pages, maps included), the health endpoints, robots.txt,
 * the sitemap and page metadata (canonical, hreflang, noindex, social image),
 * sign-up email verification (outbox email, dashboard banner, the link), the
 * password reset flow in Mongolian (outbox email, mismatch and bad-token
 * errors, old sessions signed out, new password works, old one refused), and
 * the per-IP limit on reset requests.
 *
 * Needs a freshly seeded database and the server started for tests:
 *   npm run db:seed && npm run build && npm run start:test, then: npm run test:e2e:hardening
 * It signs in twice; leave a minute after another suite that signs in.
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
const OUTBOX = path.resolve(ROOT, process.env.EMAIL_OUTBOX_DIR ?? 'storage/outbox');
const SHOTS = process.env.SCREENSHOT_DIR; // optional: save screenshots here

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
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
const go = async (p, url) => {
  const res = await p.goto(url.startsWith('http') ? url : BASE + url);
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  return res;
};
const waitUrl = (p, re, timeout = 15000) => p.waitForURL(re, { timeout }).then(() => true, () => false);
const appears = (locator, timeout = 15000) => locator.first().waitFor({ timeout }).then(() => true, () => false);
const until = async (fn, timeout = 10000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  return fn();
};
function emailsSince(since) {
  if (!fs.existsSync(OUTBOX)) return [];
  return fs
    .readdirSync(OUTBOX)
    .filter((f) => f.endsWith('.json') && fs.statSync(path.join(OUTBOX, f)).mtimeMs >= since)
    .map((f) => JSON.parse(fs.readFileSync(path.join(OUTBOX, f), 'utf8')));
}
const emailFor = (since, tag, to) => until(() => emailsSince(since).find((e) => e.tag === tag && e.to === to), 8000);
const linkIn = (email) => {
  const m = email?.html.match(/href="([^"]+)"/g)?.map((h) => h.slice(6, -1).replace(/&amp;/g, '&')) ?? [];
  return m.find((u) => u.includes('/api/auth/'));
};
const meta = (p, sel, attr = 'content') => p.locator(sel).first().getAttribute(attr).catch(() => null);

(async () => {
  const sql = postgres(databaseUrl(), { max: 2, onnotice: () => {} });
  const t0 = Date.now();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const csp = [];
  const newPage = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
    await ctx.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) =>
        console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`),
      );
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${p.url()}: ${e.message}`));
    p.on('console', (m) => {
      if (m.type() !== 'error') return;
      if (/Content Security Policy|CSP violation/.test(m.text())) csp.push(`${p.url()}: ${m.text()}`);
      else if (!/401|403|404|Failed to load resource/.test(m.text())) errors.push(`${p.url()}: ${m.text()}`);
    });
    return p;
  };
  const shot = async (p, name) => SHOTS && p.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });

  // ── Headers and health ────────────────────────────────────────────
  const home = await fetch(`${BASE}/en`);
  const h = (n) => home.headers.get(n) ?? '';
  check('CSP header with frame-ancestors none and no unsafe-eval', /default-src 'self'/.test(h('content-security-policy')) && /frame-ancestors 'none'/.test(h('content-security-policy')) && !/unsafe-eval/.test(h('content-security-policy')));
  check('nosniff, DENY, referrer and permissions policies', h('x-content-type-options') === 'nosniff' && h('x-frame-options') === 'DENY' && h('referrer-policy') === 'strict-origin-when-cross-origin' && /geolocation=\(self\)/.test(h('permissions-policy')));
  check('no X-Powered-By; no HSTS over plain http', !home.headers.has('x-powered-by') && !home.headers.has('strict-transport-security'));
  const live = await fetch(`${BASE}/api/health`);
  const liveBody = await live.json().catch(() => ({}));
  check('liveness answers ok and is never cached', live.status === 200 && liveBody.status === 'ok' && /no-store/.test(live.headers.get('cache-control') ?? ''));
  const ready = await fetch(`${BASE}/api/health?ready=1`);
  const readyBody = await ready.json().catch(() => ({}));
  check('readiness checks the database (and Redis when set)', ready.status === 200 && readyBody.checks?.database?.ok === true, JSON.stringify(readyBody.checks));
  check('health reveals no configuration', !/postgres|redis:\/\/|secret/i.test(JSON.stringify(readyBody)));

  // ── robots.txt and the sitemap ────────────────────────────────────
  const robots = await (await fetch(`${BASE}/robots.txt`)).text();
  check('robots blocks dashboards, checkout and the API', /Disallow: \/api\//.test(robots) && /Disallow: \/en\/tourist/.test(robots) && /Disallow: \/zh\/checkout/.test(robots) && /Disallow: \/mn\/reset-password/.test(robots));
  check('robots does not block the host sign-up page', !/Disallow: \/en\/signup/.test(robots) && !/Disallow: \/\*/.test(robots));
  check('robots points to the sitemap', /Sitemap: .*\/sitemap\.xml/.test(robots));
  const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
  const stayCount = (sitemap.match(/<loc>[^<]*\/en\/stays\/[^<]+<\/loc>/g) ?? []).length;
  const published = (await sql`SELECT count(*)::int AS n FROM properties WHERE status = 'published'`)[0].n;
  check('sitemap lists every published stay', stayCount === published, `${stayCount} of ${published}`);
  check('sitemap carries hreflang alternates', /hreflang="mn-MN"/.test(sitemap) && /hreflang="zh-Hans"/.test(sitemap) && /hreflang="x-default"/.test(sitemap));
  check('sitemap leaves out private pages', !/\/(tourist|owner|admin|login|checkout)\b/.test(sitemap.replace(/signup\/owner/g, '')));

  // ── Metadata and CSP in the browser ───────────────────────────────
  const visitor = await newPage();
  await go(visitor, '/en');
  check('home: canonical and language alternates', (await meta(visitor, 'link[rel=canonical]', 'href'))?.endsWith('/en') && (await meta(visitor, 'link[rel=alternate][hreflang="mn-MN"]', 'href'))?.endsWith('/mn') && (await meta(visitor, 'link[rel=alternate][hreflang="x-default"]', 'href'))?.endsWith('/en'));
  const og = await meta(visitor, 'meta[property="og:image"]');
  check('home: default social image', !!og && og.endsWith('/og.jpg') && (await meta(visitor, 'meta[name="twitter:card"]')) === 'summary_large_image', og ?? '');
  const ogRes = og ? await fetch(og.replace(/^https?:\/\/[^/]+/, BASE)) : null;
  check('social image is served', ogRes?.status === 200 && ogRes.headers.get('content-type') === 'image/jpeg');
  await go(visitor, '/mn/search');
  check('search: canonical follows the language', (await meta(visitor, 'link[rel=canonical]', 'href'))?.endsWith('/mn/search'));
  const slug = (await sql`SELECT slug FROM properties WHERE status = 'published' ORDER BY slug LIMIT 1`)[0].slug;
  await go(visitor, `/zh/stays/${slug}`);
  check('stay: canonical and alternates', (await meta(visitor, 'link[rel=canonical]', 'href'))?.endsWith(`/zh/stays/${slug}`) && (await meta(visitor, 'link[rel=alternate][hreflang="en"]', 'href'))?.endsWith(`/en/stays/${slug}`));
  const hasPhoto = (await sql`SELECT count(*)::int AS n FROM property_images i JOIN properties p ON p.id = i.property_id WHERE p.slug = ${slug}`)[0].n > 0;
  const stayOg = await meta(visitor, 'meta[property="og:image"]');
  check('stay: social card keeps the site name and has an image (its photo, else the default)', (await meta(visitor, 'meta[property="og:site_name"]')) === 'GERSTAY' && !!stayOg && (hasPhoto ? !stayOg.endsWith('/og.jpg') : stayOg.endsWith('/og.jpg')), stayOg ?? 'none');
  // Link-preview crawlers that don't run JavaScript get the tags in <head>, not streamed into <body>.
  const botHtml = await (await fetch(`${BASE}/en/stays/${slug}`, { headers: { 'user-agent': 'facebookexternalhit/1.1' } })).text();
  const headEnd = botHtml.indexOf('</head>');
  check('stay: preview crawlers get the metadata in <head>', ['og:title', 'og:image', 'rel="canonical"', 'name="description"'].every((m) => { const i = botHtml.indexOf(m); return i > 0 && i < headEnd; }));
  await go(visitor, '/en/explore?lat=47.92&lng=106.92');
  await appears(visitor.locator('canvas.maplibregl-canvas'), 15000);
  await go(visitor, '/en/search?view=map');
  await go(visitor, '/en/login');
  check('login is noindex', /noindex/.test((await meta(visitor, 'meta[name=robots]')) ?? ''));
  await go(visitor, '/en/does-not-exist');
  check('no CSP violations on home, search, stay, explore, map and login', csp.length === 0, csp.slice(0, 3).join(' | '));

  // ── Sign-up sends a verification email; the banner until confirmed ─
  const email = `hardening.${Date.now()}@example.com`;
  const oldPassword = 'first-password-1';
  const newPassword = 'second-password-2';
  const guest = await newPage();
  await go(guest, '/mn/signup');
  await guest.fill('#name', 'Хатуужилт Шалгагч');
  await guest.fill('#email', email);
  await guest.fill('#password', oldPassword);
  await guest.click('button[type=submit]');
  check('sign-up lands in the tourist dashboard', await waitUrl(guest, /\/mn\/tourist/));
  const banner = guest.locator('[data-testid=verify-banner]:visible');
  check('dashboard shows the "confirm your email" banner', await appears(banner));
  await shot(guest, 'verify-banner-mn');
  const verifyMail = await emailFor(t0, 'verify-email', email);
  check('verification email sent in Mongolian', !!verifyMail && /[А-Яа-яӨөҮү]/.test(verifyMail.subject), verifyMail?.subject);
  const verifyLink = linkIn(verifyMail);
  check('email links to the verify endpoint with a callback', !!verifyLink && /verify-email\?token=/.test(verifyLink) && /callbackURL=%2Fmn%2Fverify-email/.test(verifyLink), verifyLink);
  await go(guest, verifyLink.replace(/^https?:\/\/[^/]+/, BASE));
  check('verify link confirms the address', await appears(guest.locator('[data-testid=verify-done]:visible')));
  const verified = (await sql`SELECT email_verified FROM users WHERE email = ${email}`)[0]?.email_verified;
  check('user is marked verified', verified === true);
  await go(guest, '/mn/tourist');
  check('banner is gone after confirming', (await guest.locator('[data-testid=verify-banner]:visible').count()) === 0);
  await go(guest, '/en/verify-email?error=invalid_token');
  check('a bad verify link says so', await appears(guest.locator('[data-testid=verify-failed]:visible')));

  // ── Password reset, in the user's language ────────────────────────
  const resetter = await newPage();
  await go(resetter, '/mn/login');
  await resetter.locator('a[href="/mn/forgot-password"]').click();
  check('login links to "forgot password"', await waitUrl(resetter, /\/mn\/forgot-password/));
  const t1 = Date.now();
  await resetter.fill('#email', email);
  await resetter.click('button[type=submit]');
  check('form confirms without saying whether the account exists', await appears(resetter.locator('[data-testid=reset-sent]')));
  const resetMail = await emailFor(t1, 'password-reset', email);
  check('reset email sent in Mongolian', !!resetMail && /[А-Яа-яӨөҮү]/.test(resetMail.subject), resetMail?.subject);
  const resetLink = linkIn(resetMail);
  check('email links to the reset endpoint', !!resetLink && /\/api\/auth\/reset-password\//.test(resetLink), resetLink);
  await go(resetter, '/en/forgot-password');
  await resetter.fill('#email', 'nobody.here@example.com');
  await resetter.click('button[type=submit]');
  check('unknown address gets the same answer', await appears(resetter.locator('[data-testid=reset-sent]')));
  check('…and no email', !(await until(() => emailsSince(t1).find((e) => e.to === 'nobody.here@example.com'), 1500)));

  await go(resetter, resetLink.replace(/^https?:\/\/[^/]+/, BASE));
  check('reset link opens the new-password form', await waitUrl(resetter, /\/mn\/reset-password\?token=/) && (await appears(resetter.locator('#confirm'))));
  await resetter.fill('#password', newPassword);
  await resetter.fill('#confirm', newPassword + 'x');
  await resetter.click('button[type=submit]');
  check('mismatched passwords are refused', await appears(resetter.locator('[role=alert]')));
  await resetter.fill('#confirm', newPassword);
  await resetter.click('button[type=submit]');
  check('new password saved', await appears(resetter.locator('[data-testid=reset-done]')));
  await shot(resetter, 'reset-done-mn');

  await go(guest, '/mn/tourist');
  check('old sessions are signed out after a reset', await waitUrl(guest, /\/mn\/login/));
  const reuse = await newPage();
  await go(reuse, resetLink.replace(/^https?:\/\/[^/]+/, BASE));
  check('a used reset link is refused', await appears(reuse.locator('[data-testid=reset-invalid]:visible')));
  await go(reuse, '/en/reset-password?token=not<valid>');
  check('a malformed token shows "link expired"', await appears(reuse.locator('[data-testid=reset-invalid]:visible')));
  await go(reuse, '/en/reset-password?token=abcdefgh12345678');
  await reuse.fill('#password', newPassword);
  await reuse.fill('#confirm', newPassword);
  await reuse.click('button[type=submit]');
  check('an unknown token is refused on submit', await appears(reuse.getByText(/expired|no longer valid/i)));

  const signin = await newPage();
  await go(signin, '/en/login');
  await signin.fill('#email', email);
  await signin.fill('#password', oldPassword);
  await signin.click('button[type=submit]');
  check('the old password no longer works', await appears(signin.locator('[role=alert]')));
  await signin.fill('#password', newPassword);
  await signin.click('button[type=submit]');
  check('the new password signs in', await waitUrl(signin, /\/en\/tourist/));

  // ── Per-IP limit on reset requests ────────────────────────────────
  const ip = `198.51.100.${Math.floor(Math.random() * 200) + 20}`;
  const codes = [];
  for (let i = 0; i < 7; i++) {
    const r = await fetch(`${BASE}/api/auth/request-password-reset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': ip },
      body: JSON.stringify({ email: `limit.${i}@example.com`, redirectTo: '/en/reset-password' }),
    });
    codes.push(r.status);
  }
  check('reset requests are limited per IP (429 after 5)', codes.slice(0, 5).every((c) => c === 200) && codes.slice(5).every((c) => c === 429), codes.join(','));
  const other = await fetch(`${BASE}/api/auth/request-password-reset`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': '198.51.100.250' },
    body: JSON.stringify({ email: 'limit.other@example.com', redirectTo: '/en/reset-password' }),
  });
  check('other IPs are not affected', other.status === 200);

  await browser.close();
  await sql`DELETE FROM users WHERE email = ${email}`;
  await sql.end();

  check('page errors: none', errors.length === 0, errors.slice(0, 5).join(' | '));
  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
