/**
 * Phase 7 end-to-end test: reviews, replies, reports, moderation, no-shows
 * and the host and platform dashboards.
 *
 * Covers the guest writing a review from the trip page (and being refused
 * without a rating), a review with contact details held for moderation, the
 * review-request email sent when the cron route completes a stay, the host
 * replying and reporting, the host marking a no-show, the admin approving,
 * hiding, restoring, dismissing and removing a reply, the all-reviews page,
 * role guards, and the Mongolian and Chinese views.
 *
 * Needs a freshly seeded database and the server started for tests:
 *   npm run db:seed && npm run build && npm run start:test, then: npm run test:e2e:reviews
 * It signs in five times, the login limit for a minute: wait a minute after
 * another suite that signs in.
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
const CRON_SECRET = process.env.CRON_SECRET ?? 'gerstay-test-cron';
const OUTBOX = path.resolve(ROOT, process.env.EMAIL_OUTBOX_DIR ?? 'storage/outbox');
const SHOTS = process.env.SCREENSHOT_DIR; // optional: save screenshots here
const PASSWORD = 'gerstay-demo';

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
const gone = (locator, timeout = 15000) => locator.first().waitFor({ state: 'detached', timeout }).then(() => true, () => false);
const text = async (locator) => ((await locator.first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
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
const emailFor = (since, tag, needle) => until(() => emailsSince(since).find((e) => e.tag === tag && (!needle || e.text.includes(needle))), 8000);

(async () => {
  const sql = postgres(databaseUrl(), { max: 2, onnotice: () => {} });
  const t0 = Date.now();
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${p.url()}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/401|403|404|Failed to load resource/.test(m.text()) && errors.push(`${p.url()}: ${m.text()}`));
    return p;
  };
  const login = async (p, email, locale = 'en') => {
    await go(p, `/${locale}/login`);
    await p.fill('#email', email);
    await p.fill('#password', PASSWORD);
    await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 15000 });
  };
  const shot = async (p, name) => SHOTS && p.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
  const stars = (p, name, n) => p.locator(`label:has(input[name=${name}][value="${n}"])`).click();
  const rating = async (slug) =>
    (await sql`SELECT avg_rating::float8 AS avg, review_count AS n FROM properties WHERE slug = ${slug}`)[0];
  const userId = async (email) => (await sql`SELECT id FROM users WHERE email = ${email}`)[0].id;
  const stayBooking = async (slug, email) =>
    (
      await sql`SELECT b.id, b.code, b.status FROM bookings b JOIN properties p ON p.id = b.property_id
                WHERE p.slug = ${slug} AND b.tourist_id = ${await userId(email)}
                ORDER BY b.check_out DESC LIMIT 1`
    )[0];

  // ── Cron completes a finished stay and asks for a review ──────────
  const hustai = await stayBooking('hustai-wild-horse-homestay', 'wei.traveller@example.com');
  await sql`UPDATE bookings SET status = 'confirmed' WHERE id = ${hustai.id}`;
  const cron = await fetch(`${BASE}/api/cron/bookings`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  const cronBody = await cron.json().catch(() => ({}));
  check('cron completes finished stays', cron.status === 200 && cronBody.completed >= 1, JSON.stringify(cronBody));
  check('the stay is completed', (await sql`SELECT status FROM bookings WHERE id = ${hustai.id}`)[0].status === 'completed');
  const request = await emailFor(t0, 'review-request', hustai.code);
  check('review request emailed in the guest’s language', !!request && request.to === 'wei.traveller@example.com' && /入住体验/.test(request.subject), request?.subject);

  // ── Guest: stays to review, a refused submit, a published review ─
  const guest = await newPage();
  await login(guest, 'traveller@example.com');
  await go(guest, '/en/tourist/reviews');
  const toWrite = guest.locator('[data-testid=stays-to-review]');
  check('tourist reviews page lists stays awaiting a review', (await toWrite.getByText('Tuul River Boutique Hotel').count()) >= 1 && (await toWrite.getByText('Karakorum Heritage Guesthouse').count()) >= 1);
  check('reviews written include the held one, marked as checked by the team', (await text(guest.locator('[data-testid=my-reviews]'))).includes('being checked'));
  const tuul = await stayBooking('tuul-river-boutique-hotel', 'traveller@example.com');
  await go(guest, '/en/tourist/trips');
  check('trip list offers "Leave a review"', (await guest.getByRole('link', { name: 'Leave a review' }).count()) >= 1);
  await go(guest, `/en/tourist/trips/${tuul.code}`);
  check('trip page shows the review form', await appears(guest.locator('[data-testid=review-form]')));
  check('form names the stay', (await text(guest.locator('#review'))).includes('How was your stay at Tuul River Boutique Hotel?'));
  await guest.fill('#review-body', 'Lovely river views and very quiet rooms.');
  await guest.locator('[data-testid=review-form]').evaluate((f) => (f.noValidate = true));
  await guest.locator('[data-testid=review-form] button[type=submit]').click();
  check('submitting without stars is refused', await appears(guest.getByText('Choose an overall rating from 1 to 5 stars.')));
  check('the typed text survives the refusal', (await guest.inputValue('#review-body')) === 'Lovely river views and very quiet rooms.');
  const before = await rating('tuul-river-boutique-hotel');
  await stars(guest, 'rating', 5);
  await stars(guest, 'cleanliness', 4);
  await guest.locator('[data-testid=review-form] button[type=submit]').click();
  check('publishing returns to the trip with a thank-you', await waitUrl(guest, /\?reviewed=1/) && (await appears(guest.getByText('Thank you! Your review is live.'))));
  const tuulReview = (await sql`SELECT id, status, rating, cleanliness FROM reviews WHERE booking_id = ${tuul.id}`)[0];
  check('review stored as published with sub-ratings', tuulReview?.status === 'published' && tuulReview.rating === 5 && tuulReview.cleanliness === 4);
  const after = await rating('tuul-river-boutique-hotel');
  check('property rating counts the new review', after.n === before.n + 1, `${before.n} → ${after.n}`);
  check('form is gone once reviewed', (await guest.locator('[data-testid=review-form]').count()) === 0);
  check('host is emailed about the new review', !!(await emailFor(t0, 'host-new-review', 'Lovely river views')));
  await shot(guest, 'review-trip-thanks');

  // Contact details hold the review for moderation.
  const karakorum = await stayBooking('karakorum-heritage-guesthouse', 'traveller@example.com');
  await go(guest, `/en/tourist/trips/${karakorum.code}`);
  await stars(guest, 'rating', 4);
  await guest.fill('#review-body', 'Great guide, call me on 9911 2233 for tips.');
  await guest.locator('[data-testid=review-form] button[type=submit]').click();
  check('review with a phone number is held', await waitUrl(guest, /\?reviewed=1/) && (await appears(guest.getByText('once our team has checked it'))));
  const held = (await sql`SELECT id, status, report_reason FROM reviews WHERE booking_id = ${karakorum.id}`)[0];
  check('held review is pending, flagged for contact details', held?.status === 'pending' && held.report_reason === 'contact_info');
  await go(guest, '/en/stays/karakorum-heritage-guesthouse');
  check('held review is not on the stay page', (await guest.getByText('call me on 9911').count()) === 0);
  await go(guest, '/en/tourist/reviews');
  check('nothing left to review', await appears(guest.getByText('No stays waiting for a review.')));
  await go(guest, '/en/admin/reviews');
  check('a traveller cannot open the moderation page', !guest.url().includes('/admin/reviews') || (await guest.locator('[data-testid=admin-reviews]').count()) === 0);

  // ── Host (Oyunaa): dashboard, reply, report ──────────────────────
  const host = await newPage();
  await login(host, 'oyunaa.host@example.com');
  await go(host, '/en/owner');
  check('owner overview shows the KPI cards', await appears(host.locator('[data-testid=owner-kpis]')));
  const chart = host.locator('[data-testid=revenue-chart]');
  check('revenue chart has 12 months', (await chart.locator('[role=img]').count()) === 12);
  check('chart has a table view', (await chart.locator('details table tbody tr').count()) === 12);
  await chart.locator('[role=img]').last().focus();
  check('focusing a month shows its tooltip', await appears(chart.locator('[role=tooltip]'), 3000));
  check('owner details show the reply rate', (await text(host.locator('[data-testid=owner-kpi-details]'))).includes('Reply rate'));
  await shot(host, 'owner-overview-kpis');

  await go(host, '/en/owner/reviews');
  const hostList = host.locator('[data-testid=owner-reviews] > li');
  const mine = hostList.filter({ hasText: 'Lovely river views' });
  check('new review waits for a reply', (await mine.count()) === 1);
  check('held review is not shown to the host', (await host.getByText('call me on 9911').count()) === 0);
  await mine.getByRole('button', { name: 'Reply', exact: true }).click();
  await mine.locator('textarea[name=reply]').fill('Thank you for staying with us – come back in winter!');
  await mine.getByRole('button', { name: 'Publish reply' }).click();
  check('replied review leaves the "needs a reply" list', await gone(host.locator('[data-testid=owner-reviews] > li', { hasText: 'Lovely river views' })));
  const reply = (await sql`SELECT owner_reply FROM reviews WHERE id = ${tuulReview.id}`)[0].owner_reply;
  check('reply stored', reply === 'Thank you for staying with us – come back in winter!');
  check('guest is emailed about the reply', !!(await emailFor(t0, 'review-reply', 'come back in winter')));
  await go(guest, '/en/stays/tuul-river-boutique-hotel');
  check('reply shows on the stay page', (await guest.getByText('come back in winter').count()) >= 1);

  await go(host, '/en/owner/reviews?show=all');
  const toReport = host.locator('[data-testid=owner-reviews] > li', { hasText: 'Lovely river views' });
  await toReport.getByRole('button', { name: 'Report' }).click();
  await toReport.locator('input[name=reason][value=other]').check();
  await toReport.getByRole('button', { name: 'Send report' }).click();
  check('"Something else" needs a note', await appears(toReport.getByText('add a short explanation')));
  await toReport.locator('textarea[name=note]').fill('Test report, please dismiss.');
  await toReport.getByRole('button', { name: 'Send report' }).click();
  check('report stored', await until(async () => (await sql`SELECT reported_at FROM reviews WHERE id = ${tuulReview.id}`)[0].reported_at != null));
  await go(host, '/en/owner/reviews?show=reported');
  check('reported tab lists it', (await host.locator('[data-testid=owner-reviews] > li', { hasText: 'Lovely river views' }).count()) === 1);

  // ── Host (Bat): no-show ──────────────────────────────────────────
  const bat = await newPage();
  await login(bat, 'bat.host@example.com');
  await go(bat, '/en/owner/reviews?show=all');
  check('a host only sees reviews of their own stays', (await bat.getByText('Lovely river views').count()) === 0);
  const turtle = await stayBooking('turtle-rock-eco-ger-lodge', 'saraa.traveller@example.com');
  await go(bat, `/en/owner/bookings/${turtle.code}`);
  check('owner booking page offers a no-show', await appears(bat.getByRole('button', { name: 'Mark as no-show' })));
  await bat.getByRole('button', { name: 'Mark as no-show' }).click();
  await bat.getByRole('button', { name: 'Yes, mark no-show' }).click();
  check('booking marked as no-show', await until(async () => (await sql`SELECT status FROM bookings WHERE id = ${turtle.id}`)[0].status === 'no_show'));
  const noShow = await emailFor(t0, 'booking-no-show', turtle.code);
  check('guest emailed about the no-show, in Mongolian', !!noShow && /ирээгүй/.test(noShow.subject), noShow?.subject);

  // ── Admin: overview and moderation ───────────────────────────────
  const admin = await newPage();
  await login(admin, 'admin@example.com');
  await go(admin, '/en/admin');
  const queueCount = (await sql`SELECT count(*)::int AS n FROM reviews WHERE status = 'pending' OR reported_at IS NOT NULL`)[0].n;
  check('admin overview shows platform KPIs', await appears(admin.locator('[data-testid=platform-kpis]')));
  check('review queue card matches the database', (await text(admin.locator('[data-testid=review-queue-card]'))).includes(String(queueCount)), `${queueCount}`);
  check('platform revenue chart', (await admin.locator('[data-testid=revenue-chart] [role=img]').count()) === 12);
  await shot(admin, 'admin-overview-kpis');

  await go(admin, '/en/admin/reviews');
  const queue = admin.locator('[data-testid=admin-reviews] > li');
  check('queue lists held and reported reviews', (await queue.count()) === queueCount, `${await queue.count()} vs ${queueCount}`);
  await shot(admin, 'admin-review-queue');
  const item = (id) => admin.locator('[data-testid=admin-reviews] > li', { has: admin.locator(`[data-review="${id}"]`) });

  // Approve the held review.
  const kBefore = await rating('karakorum-heritage-guesthouse');
  await item(held.id).getByRole('button', { name: 'Approve and publish' }).click();
  check('approved review leaves the queue', await gone(item(held.id)));
  check('approved review is published', (await sql`SELECT status FROM reviews WHERE id = ${held.id}`)[0].status === 'published');
  check('rating counts the approved review', (await rating('karakorum-heritage-guesthouse')).n === kBefore.n + 1);
  check('host emailed once the review is live', !!(await emailFor(t0, 'host-new-review', 'Great guide')));

  // Dismiss the host's report, then remove the host's reply.
  await item(tuulReview.id).getByRole('button', { name: 'Keep it up' }).click();
  check('dismissed report leaves the queue', await gone(item(tuulReview.id)));
  check('report cleared', (await sql`SELECT reported_at FROM reviews WHERE id = ${tuulReview.id}`)[0].reported_at === null);

  // Hide the seeded reported review (note required), then restore it.
  const seededReported = (await sql`SELECT id FROM reviews WHERE reported_by IS NOT NULL AND status = 'published' LIMIT 1`)[0];
  const tBefore = await rating('tuul-river-boutique-hotel');
  await item(seededReported.id).getByRole('button', { name: 'Hide review' }).click();
  await item(seededReported.id).locator('form').evaluate((f) => (f.noValidate = true));
  await item(seededReported.id).getByRole('button', { name: 'Hide review' }).click();
  check('hiding needs a reason', await appears(admin.getByText('Add a reason before hiding.')));
  await item(seededReported.id).locator('textarea[name=note]').fill('Talks about the airport transfer, not the stay.');
  await item(seededReported.id).getByRole('button', { name: 'Hide review' }).click();
  check('hidden review leaves the queue', await gone(item(seededReported.id)));
  const hiddenRow = (await sql`SELECT status, moderation_note FROM reviews WHERE id = ${seededReported.id}`)[0];
  check('review hidden with its note', hiddenRow.status === 'hidden' && hiddenRow.moderation_note.includes('airport'));
  check('rating drops the hidden review', (await rating('tuul-river-boutique-hotel')).n === tBefore.n - 1);
  await go(admin, '/en/admin/reviews?show=hidden');
  check('hidden tab lists it', (await item(seededReported.id).count()) === 1);
  await item(seededReported.id).getByRole('button', { name: 'Restore' }).click();
  check('restored review leaves the hidden tab', await gone(item(seededReported.id)));
  check('rating counts it again', (await rating('tuul-river-boutique-hotel')).n === tBefore.n);

  await go(admin, '/en/admin/reviews?show=all');
  await item(tuulReview.id).getByRole('button', { name: 'Remove host reply' }).click();
  await item(tuulReview.id).getByRole('button', { name: 'Remove', exact: true }).click();
  check('admin removes a host reply', await until(async () => (await sql`SELECT owner_reply FROM reviews WHERE id = ${tuulReview.id}`)[0].owner_reply === null));

  // ── Chinese: Li Wei reviews the stay the cron just completed ─────
  const wei = await newPage();
  await login(wei, 'wei.traveller@example.com', 'zh');
  await go(wei, '/zh/tourist/reviews');
  check('zh: stays to review', (await text(wei.locator('h2', { hasText: '待评价的入住' }))).length > 0 && (await wei.locator('[data-testid=stays-to-review] li').count()) >= 1);
  await go(wei, `/zh/tourist/trips/${hustai.code}`);
  await stars(wei, 'rating', 5);
  await wei.fill('#review-body', '马很美，主人很热情。');
  await wei.locator('[data-testid=review-form] button[type=submit]').click();
  check('zh: review published', await waitUrl(wei, /\?reviewed=1/) && (await appears(wei.getByText('谢谢！您的评价已发布。'))));
  const weiNotice = await emailFor(t0, 'host-new-review', '马很美');
  check('host notice is in the host’s language, not the guest’s', !!weiNotice && weiNotice.subject === 'New 5-star review for Hustai Wild Horse Homestay', weiNotice?.subject);
  await shot(wei, 'review-zh');

  // ── Mongolian, signed out: all-reviews page ──────────────────────
  const anon = await newPage();
  await go(anon, '/mn/stays/tuul-river-boutique-hotel/reviews');
  check('mn: all-reviews page', (await text(anon.locator('h1'))) === 'Зочдын сэтгэгдэл' && (await anon.locator('article, li').filter({ hasText: 'Lovely river views' }).count()) >= 1);
  await go(anon, '/en/stays/no-such-stay/reviews');
  check('unknown stay shows not found', (await anon.getByText('Lost on the steppe').count()) >= 1);
  await go(anon, '/en/owner/reviews');
  check('signed out owner reviews asks to log in', anon.url().includes('/login'));

  // Dark mode screenshot of the moderation queue.
  if (SHOTS) {
    await admin.emulateMedia({ colorScheme: 'dark' });
    await admin.evaluate(() => document.documentElement.classList.add('dark'));
    await go(admin, '/en/admin');
    await admin.evaluate(() => document.documentElement.classList.add('dark'));
    await shot(admin, 'admin-overview-dark');
  }

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  await sql.end();
  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
