/**
 * Phase 6 end-to-end test: booking and payments.
 *
 * Covers reserving from a stay page (with the sign-in detour), the 15-minute
 * hold, paying by QPay (bank callback, and polling when the callback never
 * comes) and by Stripe Checkout (signed webhook), confirmation and
 * cancellation emails, guest cancellation with a policy refund, host
 * cancellation with a full refund, hold expiry through the cron route, a
 * payment that arrives after the hold ended, the owner's bookings pages,
 * webhook and callback authentication, and the Mongolian and Chinese views.
 *
 * Needs a freshly seeded database and the server started against the
 * payment sandbox:
 *   npm run db:seed && npm run build && npm run start:test, then: npm run test:booking
 * The test starts the sandbox on port 4020 and the Open-Meteo stand-in on
 * 4010 itself (or reuses ones already running there). It signs in three
 * times, within the login limit of 5 a minute.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script, uses the preinstalled Playwright
const { chromium } = require('playwright');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const fs = require('node:fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const path = require('node:path');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const postgres = require('postgres').default;
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const payments = require('./fixtures/payments.cjs');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const openMeteo = require('./fixtures/open-meteo.cjs');

const ROOT = path.resolve(__dirname, '../..');
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const SANDBOX = 'http://127.0.0.1:4020';
const CRON_SECRET = process.env.CRON_SECRET ?? 'gerstay-test-cron';
const OUTBOX = path.resolve(ROOT, process.env.EMAIL_OUTBOX_DIR ?? 'storage/outbox');
const SHOTS = process.env.SCREENSHOT_DIR; // optional: save screenshots here
const PASSWORD = 'gerstay-demo';
const BOOK_SUBMIT = 'form:has(input[name=phone]) button[type=submit]';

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
const text = async (locator) => ((await locator.first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
const mnt = (s) => Number(String(s).replace(/[^\d]/g, ''));
const sandbox = async (p, init) => (await fetch(SANDBOX + p, init)).json();
const sandboxState = () => sandbox('/__test/state');

const year = new Date().getUTCFullYear() + 1;
const stay = (slug, inDay, outDay, month = '07') =>
  `/stays/${slug}?checkIn=${year}-${month}-${inDay}&checkOut=${year}-${month}-${outDay}&guests=2`;

/** Emails written to the outbox since `since`, as parsed JSON. */
function emailsSince(since) {
  if (!fs.existsSync(OUTBOX)) return [];
  return fs
    .readdirSync(OUTBOX)
    .filter((f) => f.endsWith('.json') && fs.statSync(path.join(OUTBOX, f)).mtimeMs >= since)
    .map((f) => JSON.parse(fs.readFileSync(path.join(OUTBOX, f), 'utf8')));
}
const emailFor = (since, tag, code) => emailsSince(since).find((e) => e.tag === tag && e.text.includes(code));

(async () => {
  const started = [];
  for (const [name, start] of [
    ['payments', () => payments.start({ port: 4020 })],
    ['open-meteo', () => openMeteo.start(4010)],
  ]) {
    try {
      started.push(await start());
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e; // one is already running: use it
      console.log(`(reusing the ${name} stand-in that is already running)`);
    }
  }
  await sandbox('/__test/reset', { method: 'POST' });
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
  const login = async (p, email) => {
    await go(p, '/en/login');
    await p.fill('#email', email);
    await p.fill('#password', PASSWORD);
    await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 15000 });
  };

  /** From a stay page with dates: reserve the best room, submit the form, land on checkout. */
  const reserve = async (p, stayUrl, locale = 'en') => {
    await go(p, `/${locale}${stayUrl}`);
    await p.locator('[data-testid=reserve-best]').click();
    await waitUrl(p, new RegExp(`/${locale}/book/`));
    await appears(p.locator(BOOK_SUBMIT));
    await p.locator(BOOK_SUBMIT).click();
    const ok = await waitUrl(p, new RegExp(`/${locale}/checkout/GS-[A-Z0-9]{6}`));
    await appears(p.locator('[data-testid=booking-code]'));
    return ok ? p.url().match(/GS-[A-Z0-9]{6}/)[0] : null;
  };
  const bookingRow = async (code) => (await sql`SELECT id, status, total_mnt, hold_expires_at FROM bookings WHERE code = ${code}`)[0];

  // ── Signed out: Reserve sends you through sign-in and back ───────
  const guest = await newPage();
  await go(guest, `/en${stay('blue-pearl-lakeside-camp', 14, 16)}`);
  const reserveBtn = guest.locator('[data-testid=reserve-best]');
  check('stay page offers "Reserve" once dates are picked', (await reserveBtn.count()) === 1);
  await go(guest, '/en/stays/blue-pearl-lakeside-camp');
  check('without dates, Reserve asks for dates', (await guest.locator('[data-testid=reserve-best]').count()) === 0 && (await guest.getByText('Choose dates to see prices and reserve.').count()) >= 1);
  await go(guest, `/en${stay('blue-pearl-lakeside-camp', 14, 16)}`);
  await guest.locator('[data-testid=reserve-best]').click();
  check('signed-out Reserve asks to log in', await waitUrl(guest, /\/en\/login\?next=%2Fen%2Fbook%2F/));
  check('login submit waits for hydration (no credentials in a URL)', (await guest.locator('form[method=post]').count()) === 1);
  await guest.fill('#email', 'traveller@example.com');
  await guest.fill('#password', PASSWORD);
  await guest.click('button[type=submit]');
  check('after login you are back on the booking form', await waitUrl(guest, /\/en\/book\/blue-pearl-lakeside-camp\?room=/));
  check('no credentials ever reached a URL', !/password=/.test(guest.url()));
  await appears(guest.locator(BOOK_SUBMIT));
  check('booking form is prefilled with the account', (await guest.locator('input[name=email]').inputValue()) === 'traveller@example.com');
  const formTotal = mnt(await text(guest.locator('[data-testid=booking-total]')));
  check('booking form shows the total', formTotal > 0, String(formTotal));
  check('booking form shows the cancellation policy', /Full refund if you cancel before/.test(await text(guest.locator('[data-testid=policy-line]'))));
  if (SHOTS) await guest.screenshot({ path: `${SHOTS}/book-form.png`, fullPage: true });

  // Bad input is refused on the server too.
  await guest.fill('input[name=phone]', '+976 (99) 11-2233');
  await guest.fill('textarea[name=requests]', 'Arriving around 18:00');
  await guest.fill('input[name=name]', ' ');
  await guest.evaluate(() => document.querySelector('form:has(input[name=phone])').setAttribute('novalidate', ''));
  await guest.locator(BOOK_SUBMIT).click();
  check('an empty name is refused', await appears(guest.getByText('Please check the highlighted fields.'), 10000));
  check('a refused form keeps what was typed', (await guest.locator('textarea[name=requests]').inputValue()) === 'Arriving around 18:00' && (await guest.locator('input[name=phone]').inputValue()) === '+976 (99) 11-2233');
  await guest.fill('input[name=name]', 'Demo Traveller');

  // ── Hold and QPay with the bank's callback ───────────────────────
  await guest.locator(BOOK_SUBMIT).click();
  check('continuing creates a hold and opens checkout', await waitUrl(guest, /\/en\/checkout\/GS-[A-Z0-9]{6}/));
  const codeA = guest.url().match(/GS-[A-Z0-9]{6}/)?.[0];
  const rowA = await bookingRow(codeA);
  check('the hold is pending payment for about 15 minutes', rowA?.status === 'pending_payment' && Math.abs(new Date(rowA.hold_expires_at) - Date.now() - 15 * 60000) < 90000);
  check('checkout shows the countdown', /Room held for 1[45]:\d\d/.test(await text(guest.getByText(/Room held for/))));
  check('checkout total matches the form', mnt(await text(guest.locator('[data-testid=booking-total]'))) === formTotal);
  await guest.getByRole('button', { name: /QPay/ }).click();
  check('QPay shows a QR code', await appears(guest.locator('[data-testid=qpay-qr] svg')));
  check('QPay offers bank app links', (await guest.getByRole('link', { name: /Sandbox bank/ }).count()) === 1);
  let st = await sandboxState();
  const invA = st.invoices.at(-1);
  check('the QPay invoice is for the booking total', invA?.amount === formTotal, `${invA?.amount}`);
  check('the QPay invoice names the booking', String(invA?.description ?? '').includes(codeA));
  // Asking again reuses the open invoice instead of creating a second one.
  await guest.reload();
  await guest.getByRole('button', { name: /QPay/ }).click();
  await appears(guest.locator('[data-testid=qpay-qr] svg'));
  check('choosing QPay again reuses the invoice', (await sandboxState()).invoices.length === 1);
  if (SHOTS) await guest.screenshot({ path: `${SHOTS}/checkout-qpay.png`, fullPage: true });
  await sandbox('/__test/qpay/pay?invoice=latest', { method: 'POST' });
  check('paying in the bank app confirms the booking', await appears(guest.locator('[data-testid=booking-confirmed]'), 20000));
  check('QPay called the app back', (await sandboxState()).callbacks.length >= 1);
  check('the booking is confirmed in the database', (await bookingRow(codeA))?.status === 'confirmed');
  if (SHOTS) await guest.screenshot({ path: `${SHOTS}/checkout-confirmed.png`, fullPage: true });
  await new Promise((r) => setTimeout(r, 1000)); // emails go out after the response
  const confirmA = emailFor(t0, 'booking-confirmed', codeA);
  check('the guest gets a confirmation email', confirmA?.to === 'traveller@example.com' && confirmA.text.includes(codeA));
  const hostA = emailFor(t0, 'host-new-booking', codeA);
  check('the host gets a new-booking email in their language', hostA?.to === 'bat.host@example.com' && /Шинэ захиалга/.test(hostA.subject), hostA?.subject);
  check('the host email has the guest contact', hostA?.text.includes('+976 (99) 11-2233') ?? false);

  // ── The trip page and guest cancellation ─────────────────────────
  await guest.getByRole('link', { name: 'View your trip' }).click();
  check('"View your trip" opens the trip', await waitUrl(guest, new RegExp(`/en/tourist/trips/${codeA}`)));
  await appears(guest.getByText('Trip details'));
  check('trip shows it is paid with QPay', (await guest.getByText(/Paid with QPay on/).count()) === 1);
  const preview = await text(guest.locator('[data-testid=refund-preview]'));
  check('trip previews the refund by policy', preview.includes(`₮${formTotal.toLocaleString('en-US')}`) && preview.includes('(100%)'), preview);
  if (SHOTS) await guest.screenshot({ path: `${SHOTS}/trip-detail.png`, fullPage: true });
  await guest.getByRole('button', { name: 'Cancel booking' }).click();
  check('cancelling asks for confirmation', (await guest.getByText('Are you sure? This can’t be undone.').count()) === 1);
  await guest.getByRole('button', { name: 'Yes, cancel' }).click();
  check('the trip shows the cancellation', await appears(guest.getByText('By you')));
  check('the refund is shown', await appears(guest.getByText(`₮${formTotal.toLocaleString('en-US')} refunded`)));
  st = await sandboxState();
  check('QPay was asked to refund the payment', st.refunds.some((r) => r.provider === 'qpay' && r.amount === formTotal));
  const [payA] = await sql`SELECT p.status FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE b.code = ${codeA} AND p.status IN ('succeeded', 'refunded', 'partially_refunded')`;
  check('the payment is marked refunded', payA?.status === 'refunded', payA?.status);
  await new Promise((r) => setTimeout(r, 1000));
  check('the guest gets a cancellation email', emailFor(t0, 'booking-cancelled', codeA)?.to === 'traveller@example.com');
  check('the host is told about the cancellation', emailFor(t0, 'host-booking-cancelled', codeA)?.to === 'bat.host@example.com');
  const [inv] = await sql`
    SELECT count(*)::int AS n FROM inventory_days d JOIN booking_items i ON i.room_type_id = d.room_type_id
    JOIN bookings b ON b.id = i.booking_id WHERE b.code = ${codeA} AND d.date >= b.check_in AND d.date < b.check_out AND (d.units_held > 0 OR d.units_booked > 0)`;
  check('the cancelled nights are free again', inv.n === 0);

  // Mongolian view of the same trip.
  await go(guest, `/mn/tourist/trips/${codeA}`);
  check('the trip renders in Mongolian', (await guest.getByText('Аяллын дэлгэрэнгүй').count()) + (await guest.locator('html[lang=mn]').count()) >= 1);
  check('Mongolian trip shows the code', (await guest.getByText(codeA).count()) >= 1);

  // ── QPay without a callback: the page polls ──────────────────────
  const codeC = await reserve(guest, stay('orkhon-waterfall-riverside-camp', 20, 22));
  check('a second hold opens checkout', !!codeC);
  await guest.getByRole('button', { name: /QPay/ }).click();
  await appears(guest.locator('[data-testid=qpay-qr] svg'));
  const before = (await sandboxState()).callbacks.length;
  await sandbox('/__test/qpay/pay?invoice=latest&callback=0', { method: 'POST' });
  check('without a callback, polling confirms the payment', await appears(guest.locator('[data-testid=booking-confirmed]'), 20000));
  check('no callback was sent', (await sandboxState()).callbacks.length === before);

  // ── Stripe Checkout with a signed webhook ────────────────────────
  const codeB = await reserve(guest, stay('turtle-rock-eco-ger-lodge', '03', '05', '08'));
  const totalB = mnt(await text(guest.locator('[data-testid=booking-total]')));
  await guest.getByRole('button', { name: /Card, Alipay or WeChat Pay/ }).click();
  check('card payment goes to Stripe Checkout', await waitUrl(guest, /127\.0\.0\.1:4020\/stripe\/pay\//));
  st = await sandboxState();
  const session = st.sessions.at(-1);
  check('the Stripe session charges MNT in minor units', session?.currency === 'mnt' && session?.amount_total === totalB * 100, `${session?.currency} ${session?.amount_total}`);
  check('the Stripe session carries the booking', session?.metadata?.booking_code === codeB || JSON.stringify(session?.metadata ?? {}).includes(codeB));
  check('Stripe gets the guest email', session?.customer_email === 'traveller@example.com');
  await guest.locator('[data-testid=stripe-pay]').click();
  check('Stripe returns to checkout', await waitUrl(guest, new RegExp(`/en/checkout/${codeB}\\?return=stripe`)));
  check('the Stripe payment confirms the booking', await appears(guest.locator('[data-testid=booking-confirmed]'), 20000));
  st = await sandboxState();
  check('the webhook was accepted', st.webhooks.some((w) => w.session === session?.id && w.type === 'checkout.session.completed' && w.status === 200), JSON.stringify(st.webhooks.at(-1)));
  await go(guest, `/en/tourist/trips/${codeB}`);
  check('trip shows a card payment', (await guest.getByText(/Paid with card \(Stripe\)/).count()) === 1);

  // ── Expiry through the cron route, then a late payment ───────────
  const codeD = await reserve(guest, stay('white-lake-volcano-lodge', 24, 26));
  await guest.getByRole('button', { name: /QPay/ }).click();
  await appears(guest.locator('[data-testid=qpay-qr] svg'));
  check('the cron route needs its secret', (await fetch(`${BASE}/api/cron/bookings`)).status === 401);
  check('a wrong cron secret is refused', (await fetch(`${BASE}/api/cron/bookings`, { headers: { Authorization: 'Bearer nope' } })).status === 401);
  await sql`UPDATE bookings SET hold_expires_at = now() - interval '1 minute' WHERE code = ${codeD}`;
  const cron = await fetch(`${BASE}/api/cron/bookings`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  const cronBody = await cron.json().catch(() => ({}));
  check('the cron route releases lapsed holds', cron.status === 200 && cronBody.expired >= 1, JSON.stringify(cronBody));
  check('the lapsed hold is expired', (await bookingRow(codeD))?.status === 'expired');
  await go(guest, `/en/checkout/${codeD}`);
  check('checkout explains the hold ended', (await guest.locator('[data-testid=booking-expired]').count()) === 1);
  check('checkout offers to book again', (await guest.getByRole('link', { name: 'Book again' }).count()) === 1);

  // The host never sees unpaid or lapsed holds.
  const host = await newPage();
  await login(host, 'bat.host@example.com');
  await go(host, '/en/owner/bookings');
  const upcoming = await text(host.locator('[data-testid=owner-bookings]'));
  check('host sees paid upcoming bookings', upcoming.includes(codeC) && upcoming.includes(codeB), upcoming.slice(0, 120));
  check('host does not see lapsed holds', !upcoming.includes(codeD));
  await go(host, '/en/owner/bookings?tab=cancelled');
  check('host sees guest cancellations', (await text(host.locator('[data-testid=owner-bookings]'))).includes(codeA));
  // (Streamed pages show the not-found view; the status is already sent by then.)
  await go(host, `/en/owner/bookings/${codeD}`);
  check('host cannot open a lapsed hold', (await host.getByText('Lost on the steppe').count()) === 1 && (await host.getByText('Booking details').count()) === 0);

  // The bank pays after the hold ended: the room is still free, so it is taken again.
  await sandbox('/__test/qpay/pay?invoice=latest', { method: 'POST' });
  await go(guest, `/en/checkout/${codeD}`);
  check('a late payment still confirms when the room is free', await appears(guest.locator('[data-testid=booking-confirmed]'), 20000));
  check('the late booking is confirmed in the database', (await bookingRow(codeD))?.status === 'confirmed');

  // ── The host cancels: full refund through Stripe ─────────────────
  await go(host, `/en/owner/bookings/${codeB}`);
  check('host booking page shows the guest', (await host.getByText('Demo Traveller').count()) >= 1);
  check('host booking page explains the full refund', (await host.getByText(`₮${totalB.toLocaleString('en-US')}`).count()) >= 1);
  if (SHOTS) await host.screenshot({ path: `${SHOTS}/owner-booking.png`, fullPage: true });
  await host.getByRole('button', { name: 'Cancel and refund' }).click();
  await host.getByRole('button', { name: 'Yes, cancel and refund' }).click();
  check('the host booking shows the cancellation', await appears(host.getByText('By you')));
  st = await sandboxState();
  check('Stripe refunded the full amount', st.refunds.some((r) => r.provider === 'stripe' && r.amount === totalB * 100), JSON.stringify(st.refunds.at(-1)));
  await go(guest, `/en/tourist/trips/${codeB}`);
  check('the guest sees the host cancelled', (await guest.getByText('By the host').count()) === 1);
  check('the guest sees the full refund', (await guest.getByText(`₮${totalB.toLocaleString('en-US')} refunded`).count()) === 1);
  await go(host, '/en/owner');
  check('owner dashboard links to all bookings', (await host.getByRole('link', { name: 'View all' }).count()) >= 1);
  if (SHOTS) {
    await go(host, '/en/owner/bookings');
    await host.screenshot({ path: `${SHOTS}/owner-bookings.png`, fullPage: true });
  }

  // ── Webhook and callback authentication ──────────────────────────
  const forged = await fetch(`${BASE}/api/payments/stripe/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=1,v1=deadbeef' },
    body: JSON.stringify({ id: 'evt_forged', type: 'checkout.session.completed', data: { object: { id: session?.id } } }),
  });
  check('a forged Stripe webhook is refused', forged.status === 400, String(forged.status));
  const unsigned = await fetch(`${BASE}/api/payments/stripe/webhook`, { method: 'POST', body: '{}' });
  check('an unsigned Stripe webhook is refused', unsigned.status === 400, String(unsigned.status));
  const [anyPayment] = await sql`SELECT id FROM payments WHERE provider = 'qpay' LIMIT 1`;
  const badToken = await fetch(`${BASE}/api/payments/qpay/callback?payment=${anyPayment.id}&token=wrong`);
  check('a QPay callback with a bad token is refused', badToken.status === 403, String(badToken.status));

  // ── Chinese: book, then release the hold yourself ────────────────
  const zh = await newPage({ colorScheme: 'dark' });
  await login(zh, 'wei.traveller@example.com');
  const codeE = await reserve(zh, stay('karakorum-heritage-guesthouse', '10', '12', '09'), 'zh');
  check('a Chinese traveller reaches checkout', !!codeE);
  check('checkout is in Chinese', (await zh.locator('html[lang^=zh]').count()) === 1 && !/Pay for your booking/.test(await text(zh.locator('h1'))));
  if (SHOTS) await zh.screenshot({ path: `${SHOTS}/checkout-zh-dark.png`, fullPage: true });
  await zh.getByRole('button', { name: /QPay/ }).first().waitFor({ timeout: 5000 }).catch(() => {});
  const cancelHold = zh.locator('button', { hasText: /取消/ }).last();
  await cancelHold.click();
  await zh.locator('button', { hasText: /取消/ }).last().click(); // confirm
  check('releasing the hold cancels the booking', await appears(zh.locator('[data-testid=booking-cancelled]')));
  check('the released hold is cancelled in the database', (await bookingRow(codeE))?.status === 'cancelled');
  const [zhEmail] = emailsSince(t0).filter((e) => e.to === 'wei.traveller@example.com');
  check('a released hold sends no email', !zhEmail);

  check('no browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  await sql.end();
  for (const s of started) s.close?.();
  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
