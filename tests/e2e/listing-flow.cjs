/**
 * Phase 3 end-to-end test: a host creates a listing (details, three-language
 * content, photos, rooms, calendar), submits it, and an admin approves it.
 * Also checks ownership and upload hardening.
 *
 * Needs a seeded database and a running server: npm run db:seed && npm start,
 * then: node tests/e2e/listing-flow.cjs  (signs in 4 times: wait a minute
 * after the auth smoke test, which trips the login rate limit)
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script, uses the preinstalled Playwright
const { chromium } = require('playwright');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('node:fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const os = require('node:os');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('node:path');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR; // optional: save screenshots here
const results = [];
const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
const visible = (p, sel) => p.locator(`${sel}:visible`);
// Dynamic sections stream in after the static shell; wait until the page is interactive.
const go = async (p, url) => {
  const res = await p.goto(url);
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  return res;
};
const reload = async (p) => {
  await p.reload();
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
};

async function fixtures() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gerstay-e2e-'));
  // A JPEG carrying EXIF (incl. GPS-like data) that must be stripped on upload.
  const photo = path.join(dir, 'lake.jpg');
  await sharp({ create: { width: 2400, height: 1600, channels: 3, background: { r: 29, g: 106, b: 150 } } })
    .composite([{ input: Buffer.from('<svg width="2400" height="1600"><circle cx="1800" cy="500" r="220" fill="#f5b46a"/><rect y="1100" width="2400" height="500" fill="#13486a"/></svg>') }])
    .withExif({ IFD0: { Copyright: 'secret-camera-owner', Artist: 'Bat' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 6/1 0/1' } })
    .jpeg()
    .toFile(photo);
  const photo2 = path.join(dir, 'ger.png');
  await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 240, g: 138, b: 103 } } }).png().toFile(photo2);
  const fake = path.join(dir, 'not-an-image.jpg');
  fs.writeFileSync(fake, 'this is not a jpeg');
  return { photo, photo2, fake };
}

(async () => {
  const files = await fixtures();
  const browser = await chromium.launch();
  const errors = [];
  const session = async (email, opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, ...opts });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && !/401|403|404|422|429|Failed to load resource/.test(m.text()) && errors.push(m.text()));
    // Sign-in is rate limited (5/min); if we hit it, wait out the window once.
    for (let attempt = 0; email && attempt < 2; attempt++) {
      await p.goto(`${BASE}/en/login`);
      await p.fill('#email', email);
      await p.fill('#password', 'gerstay-demo');
      await p.click('button[type=submit]');
      const ok = await p.waitForURL(/\/en\/(owner|admin|tourist)$/, { timeout: 15000 }).then(() => true, () => false);
      if (ok) break;
      if (attempt === 1) throw new Error(`could not sign in as ${email}`);
      await p.waitForTimeout(61000);
    }
    return p;
  };
  const saved = (p) => visible(p, '[role=status]').filter({ hasText: 'Saved' }).first().waitFor({ timeout: 10000 }).then(() => true, () => false);

  // ── 1. Host creates a draft ──────────────────────────────────────
  const host = await session('bat.host@example.com');
  await go(host, `${BASE}/en/owner/properties`);
  check('host sees seeded listings', (await visible(host, 'main ul > li').count()) >= 3);
  await host.getByRole('link', { name: 'New listing' }).first().click();
  await host.waitForURL('**/owner/properties/new');
  await host.click('button[type=submit]');
  await visible(host, '#name-error').waitFor();
  check('create: name and aimag required', (await visible(host, '#aimag-error').count()) === 1);
  await host.locator('label:has(input[value=ger_camp])').click();
  await host.fill('#name', 'Test Lake Camp');
  await host.selectOption('#aimag', 'khuvsgul');
  await host.click('button[type=submit]');
  await host.waitForURL(/\/en\/owner\/properties\/[0-9a-f-]{36}$/);
  const editor = host.url().replace(BASE, '');
  const propertyId = editor.split('/').pop();
  await host.waitForLoadState('networkidle');
  check('draft created, editor opens', (await visible(host, 'h1').textContent()) === 'Test Lake Camp');
  check('submit disabled until checklist complete', await host.getByRole('button', { name: 'Submit for review' }).isDisabled());
  check('location defaults to aimag centre', (await host.inputValue('#lat')).startsWith('49.6'));

  // ── 2. Details ───────────────────────────────────────────────────
  await host.fill('#lat', '35.2');
  await host.getByRole('button', { name: 'Save details' }).click();
  await visible(host, '#lat-error').waitFor();
  check('coordinates outside Mongolia rejected', (await visible(host, '#lat-error').textContent()) === 'Must be inside Mongolia');
  await host.fill('#lat', '51.1012');
  await host.fill('#lng', '100.5121');
  await host.fill('#soum', 'Khankh');
  await host.check('input[name=seasonal]');
  await host.selectOption('#seasonStartMonth', '6');
  await host.selectOption('#seasonEndMonth', '9');
  await host.locator('label:has(input[name=cancellationPolicy][value=flexible])').click();
  await host.locator('label', { hasText: 'Hot shower' }).click();
  await host.locator('label', { hasText: 'Horse riding' }).click();
  await host.getByRole('button', { name: 'Save details' }).click();
  check('details saved', await saved(host));
  await reload(host);
  check('details persisted', (await host.inputValue('#soum')) === 'Khankh' && (await host.inputValue('#seasonEndMonth')) === '9');

  // ── 3. Content in three languages ────────────────────────────────
  await go(host, `${BASE}${editor}/content`);
  await host.fill('#shortDescription-en', 'Gers on the quiet north shore of Khuvsgul.');
  await host.fill('#description-en', 'Twelve felt gers with wood stoves, a sauna and horses for hire.');
  await host.getByRole('button', { name: 'Save English' }).click();
  check('English text saved', await saved(host));
  await host.getByRole('tab', { name: /Монгол/ }).click();
  await host.fill('#name-mn', 'Туршилтын нуурын бааз');
  await host.fill('#shortDescription-mn', 'Хөвсгөлийн хойд эрэгт байрлах гэр бааз.');
  await host.getByRole('button', { name: 'Save Монгол' }).click();
  check('Mongolian text saved', await saved(host));
  await host.getByRole('tab', { name: /中文/ }).click();
  await host.fill('#shortDescription-zh', '只有简介没有名称');
  await host.getByRole('button', { name: 'Save 中文' }).click();
  await visible(host, '#name-zh-error').waitFor();
  check('a language needs a name', true);
  await host.fill('#name-zh', '测试湖畔营地');
  await host.getByRole('button', { name: 'Save 中文' }).click();
  await host.waitForTimeout(800);
  await reload(host);
  check('three languages marked added', (await host.getByRole('tab', { name: /\(added\)/ }).count()) === 3);

  // ── 4. Photos ────────────────────────────────────────────────────
  await go(host, `${BASE}${editor}/photos`);
  await host.locator('input[type=file]').setInputFiles([files.photo, files.photo2, files.fake]);
  await visible(host, '[role=alert]').filter({ hasText: "isn't a supported image" }).waitFor({ timeout: 20000 });
  check('non-image rejected', true);
  await visible(host, 'ol li img').nth(1).waitFor({ timeout: 10000 });
  check('two photos uploaded', (await visible(host, 'ol li').count()) === 2);
  check('first photo is cover', (await visible(host, 'ol li').first().textContent()).includes('Cover'));
  const firstSrc = await visible(host, 'ol li img').first().getAttribute('src');
  const mediaUrl = decodeURIComponent(new URL(firstSrc, BASE).searchParams.get('url') ?? firstSrc);
  const media = await host.request.get(`${BASE}${mediaUrl}`);
  const meta = await sharp(await media.body()).metadata();
  check('stored as WebP, resized to ≤2000px', meta.format === 'webp' && meta.width === 2000, `${meta.format} ${meta.width}x${meta.height}`);
  check('EXIF stripped', !meta.exif, meta.exif ? `${meta.exif.length} bytes of EXIF` : '');
  check('media served immutable', (media.headers()['cache-control'] ?? '').includes('immutable'));
  await visible(host, 'ol li').nth(1).getByRole('button', { name: 'Make cover' }).click();
  await host.waitForTimeout(1200);
  check('cover can be changed', (await visible(host, 'ol li').nth(1).textContent()).includes('Cover'));
  await visible(host, 'ol li').nth(1).getByRole('button', { name: 'Move earlier' }).click();
  await host.waitForTimeout(1200);
  check('photos reorder', (await visible(host, 'ol li').first().textContent()).includes('Cover'));

  // ── 5. Rooms ─────────────────────────────────────────────────────
  await go(host, `${BASE}${editor}/rooms`);
  await host.getByRole('button', { name: 'Save room type' }).click();
  await visible(host, 'form [role=alert]').waitFor();
  check('room needs a name and price', true);
  await host.fill('#new-name_en', 'Lakeside ger');
  await host.fill('#new-name_mn', 'Нуурын эргийн гэр');
  await host.fill('#new-basePriceMnt', '150000');
  await host.fill('#new-totalUnits', '5');
  await host.fill('#new-maxGuests', '3');
  await host.fill('#new-beds_single', '3');
  await host.getByRole('button', { name: 'Save room type' }).click();
  await visible(host, 'li h2').filter({ hasText: 'Lakeside ger' }).waitFor({ timeout: 10000 });
  check('room created', (await visible(host, 'main').textContent()).includes('₮150,000 / night'));

  // ── 6. Calendar ──────────────────────────────────────────────────
  await go(host, `${BASE}${editor}/calendar?month=2027-07`);
  await host.locator('button[data-date="2027-07-10"]').click();
  await host.locator('button[data-date="2027-07-12"]').click();
  check('range selection', (await visible(host, 'form').filter({ hasText: 'Apply' }).textContent()).includes('3 nights selected'));
  await host.fill('#cal-price', '200000');
  await host.getByRole('button', { name: 'Apply to selection' }).click();
  await visible(host, '[role=status]').filter({ hasText: '3 nights updated' }).waitFor({ timeout: 10000 });
  await host.waitForTimeout(800);
  check('custom price shown', (await host.locator('button[data-date="2027-07-11"]').textContent()).includes('200K'));
  await host.locator('button[data-date="2027-07-20"]').click();
  await host.locator('button[data-date="2027-07-21"]').click();
  await host.locator('label', { hasText: 'Set units' }).click();
  await host.fill('#cal-units', '9');
  await host.getByRole('button', { name: 'Apply to selection' }).click();
  await visible(host, '#cal-units-error').waitFor();
  check('units capped at room total', (await visible(host, '#cal-units-error').textContent()).includes("Can't be more"));
  await host.locator('label', { hasText: /^Close$/ }).click();
  await host.getByRole('button', { name: 'Apply to selection' }).click();
  await visible(host, '[role=status]').filter({ hasText: '2 nights updated' }).waitFor({ timeout: 10000 });
  await host.waitForTimeout(800);
  check('nights closed', (await host.locator('button[data-date="2027-07-20"]').textContent()).includes('Closed'));
  await go(host, `${BASE}${editor}/calendar?month=2027-01`);
  check('off-season nights marked', (await host.locator('button[data-date="2027-01-15"]').textContent()).includes('Off season'));
  await go(host, `${BASE}${editor}/calendar?month=2020-01`);
  check('past months clamp to today', !(await host.locator('button[data-date="2020-01-15"]').count()));

  // ── 7. Submit for review ─────────────────────────────────────────
  await go(host, `${BASE}${editor}`);
  const submit = host.getByRole('button', { name: 'Submit for review' });
  check('checklist complete enables submit', await submit.isEnabled());
  await submit.click();
  await host.getByRole('button', { name: 'Withdraw from review' }).waitFor({ timeout: 10000 });
  check('listing in review', (await visible(host, 'main header').textContent()).includes('In review'));

  // ── 8. Ownership & upload hardening ──────────────────────────────
  const other = await session('oyunaa.host@example.com');
  // Streaming pages can't change the HTTP status once the shell is sent, so
  // check what renders: the not-found screen and none of the listing's data.
  await go(other, `${BASE}${editor}`);
  await visible(other, 'h1').filter({ hasText: 'Lost on the steppe' }).waitFor({ timeout: 10000 }).catch(() => {});
  const otherText = await visible(other, 'main').textContent();
  check("other host gets not-found for someone else's listing", otherText.includes('Lost on the steppe') && !otherText.includes('Test Lake Camp'));
  const otherUpload = await other.request.post(`${BASE}/api/owner/properties/${propertyId}/photos`, {
    multipart: { files: { name: 'x.png', mimeType: 'image/png', buffer: fs.readFileSync(files.photo2) } },
  });
  check("other host can't upload to it", otherUpload.status() === 404, String(otherUpload.status()));
  const tourist = await session('traveller@example.com');
  const touristUpload = await tourist.request.post(`${BASE}/api/owner/properties/${propertyId}/photos`, {
    multipart: { files: { name: 'x.png', mimeType: 'image/png', buffer: fs.readFileSync(files.photo2) } },
  });
  check('tourist upload forbidden', touristUpload.status() === 403, String(touristUpload.status()));
  const crossSite = await host.request.post(`${BASE}/api/owner/properties/${propertyId}/photos`, {
    headers: { origin: 'https://evil.example' },
    multipart: { files: { name: 'x.png', mimeType: 'image/png', buffer: fs.readFileSync(files.photo2) } },
  });
  check('cross-origin upload rejected', crossSite.status() === 403, String(crossSite.status()));
  const traversal = await host.request.get(`${BASE}/media/..%2F..%2Fpackage.json`);
  check('media route rejects traversal', traversal.status() === 404, String(traversal.status()));

  // ── 9. Admin approves ────────────────────────────────────────────
  const admin = await session('admin@example.com');
  await go(admin, `${BASE}/en/admin/listings`);
  const row = visible(admin, 'main li').filter({ hasText: 'Test Lake Camp' });
  check('listing in admin review queue', (await row.count()) === 1);
  await row.getByRole('button', { name: 'Approve' }).click();
  await admin.waitForTimeout(1500);
  await go(admin, `${BASE}/en/admin/listings?status=published`);
  check('approved listing is live', (await visible(admin, 'main li').filter({ hasText: 'Test Lake Camp' }).count()) === 1);
  await go(admin, `${BASE}/en/admin/hosts`);
  check('hosts page lists verified hosts', (await visible(admin, 'main li').filter({ hasText: 'Verified' }).count()) >= 2);
  if (SHOTS) await admin.screenshot({ path: path.join(SHOTS, 'admin-hosts-en.png') });

  await go(host, `${BASE}/en/owner/properties`);
  check('host sees listing live', (await visible(host, 'main li').filter({ hasText: 'Test Lake Camp' }).textContent()).includes('Live'));
  await go(host, `${BASE}/zh/owner/properties/${propertyId}/content`);
  check('editor localized (zh), name falls back per locale', (await visible(host, 'h1').textContent()) === '测试湖畔营地');

  if (SHOTS) {
    const shot = await session('bat.host@example.com', { deviceScaleFactor: 2, viewport: { width: 1360, height: 980 } });
    await go(shot, `${BASE}/en/owner/properties`);
    await shot.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await shot.screenshot({ path: path.join(SHOTS, 'owner-listings-en.png') });
    await go(shot, `${BASE}/mn${editor.slice(3)}`);
    await shot.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await shot.screenshot({ path: path.join(SHOTS, 'listing-details-mn.png') });
    await go(shot, `${BASE}/en${editor.slice(3)}/photos`);
    await shot.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await shot.screenshot({ path: path.join(SHOTS, 'listing-photos-en.png') });
    await shot.emulateMedia({ colorScheme: 'dark' });
    await shot.evaluate(() => localStorage.setItem('gerstay-theme', 'dark'));
    await go(shot, `${BASE}/en${editor.slice(3)}/calendar?month=2027-07`);
    await shot.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await shot.locator('button[data-date="2027-07-14"]').click();
    await shot.locator('button[data-date="2027-07-17"]').click();
    await shot.screenshot({ path: path.join(SHOTS, 'listing-calendar-en-dark.png') });
  }

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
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
