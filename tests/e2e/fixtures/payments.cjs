/**
 * A local payment sandbox: stands in for QPay's merchant API (v2) and the
 * parts of Stripe's API the app uses (Checkout Sessions, refunds, signed
 * webhooks), plus fake "bank app" and "Stripe checkout" pages to pay on.
 *
 * The app talks to it through its normal code paths when started with
 * tests/e2e/test.env (npm run start:test / npm run dev:payments). Browser tests
 * use it, and so can developers without real QPay or Stripe accounts:
 *
 *   npm run payments:sandbox      # http://127.0.0.1:4020
 *
 * Test-only helpers:
 *   GET  /__test/state                       invoices, sessions, refunds, webhooks
 *   POST /__test/qpay/pay?invoice=latest     pay an invoice (&callback=0 skips QPay's callback)
 *   POST /__test/stripe/pay?session=latest   pay a session  (&webhook=0 skips the webhook)
 *   POST /__test/reset
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const http = require('node:http');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const crypto = require('node:crypto');

const id = (prefix) => `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
const money = (n) => `₮${Number(n).toLocaleString('en-US')}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function start({
  port = Number(process.env.SANDBOX_PORT ?? 4020),
  appUrl = process.env.APP_URL ?? 'http://localhost:3000',
  webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_gerstay_test',
} = {}) {
  const base = `http://127.0.0.1:${port}`;
  const state = { invoices: [], sessions: [], refunds: [], webhooks: [], callbacks: [], tokens: 0 };
  const idem = new Map();

  const page = (title, body) =>
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;background:#f3f5f8;margin:0;display:grid;place-items:center;min-height:100vh}
main{background:#fff;border-radius:16px;padding:28px;max-width:420px;width:90%;box-shadow:0 8px 30px #0001}
h1{font-size:20px;margin:0 0 4px}.amt{font-size:32px;font-weight:700;margin:16px 0}.muted{color:#667;font-size:14px}
button,a.btn{display:inline-block;border:0;border-radius:999px;padding:12px 20px;font-size:15px;font-weight:600;cursor:pointer;text-decoration:none}
.pay{background:#2563eb;color:#fff}.cancel{background:#eef;color:#334;margin-left:8px}.tag{background:#fde68a;border-radius:6px;padding:2px 8px;font-size:12px;font-weight:600}</style></head>
<body><main>${body}</main></body></html>`;

  async function readBody(req) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    return Buffer.concat(chunks).toString('utf8');
  }
  const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Request-Id': id('req') });
    res.end(JSON.stringify(body));
  };
  const html = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
  };
  const stripeError = (res, status, message) => json(res, status, { error: { type: 'invalid_request_error', message } });

  // ── QPay ────────────────────────────────────────────────────────
  function payInvoice(inv, { callback = true } = {}) {
    if (inv.status !== 'OPEN') return false;
    inv.status = 'PAID';
    inv.payment_id = String(Date.now()) + String(Math.floor(Math.random() * 1000));
    if (callback && inv.callback_url) {
      state.callbacks.push(inv.callback_url);
      fetch(inv.callback_url).catch(() => {});
    }
    return true;
  }

  // ── Stripe ──────────────────────────────────────────────────────
  function sessionObject(s) {
    return {
      id: s.id,
      object: 'checkout.session',
      url: s.status === 'open' ? `${base}/stripe/pay/${s.id}` : null,
      status: s.status,
      payment_status: s.payment_status,
      amount_total: s.amount_total,
      currency: s.currency,
      client_reference_id: s.client_reference_id,
      customer_email: s.customer_email,
      payment_intent: s.payment_intent,
      metadata: s.metadata,
      success_url: s.success_url,
      cancel_url: s.cancel_url,
      expires_at: s.expires_at,
      mode: 'payment',
      livemode: false,
    };
  }
  async function sendWebhook(type, s) {
    const event = { id: id('evt'), object: 'event', type, created: Math.floor(Date.now() / 1000), livemode: false, data: { object: sessionObject(s) } };
    const payload = JSON.stringify(event);
    const t = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', webhookSecret).update(`${t}.${payload}`).digest('hex');
    const record = { type, id: event.id, session: s.id, status: null };
    state.webhooks.push(record);
    try {
      const r = await fetch(`${appUrl}/api/payments/stripe/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${sig}` },
        body: payload,
      });
      record.status = r.status;
    } catch (e) {
      record.status = String(e);
    }
    return record;
  }
  async function paySession(s, { webhook = true } = {}) {
    if (s.status !== 'open') return false;
    s.status = 'complete';
    s.payment_status = 'paid';
    s.payment_intent = id('pi');
    if (webhook) await sendWebhook('checkout.session.completed', s);
    return true;
  }
  /** Stripe-node sends form-encoded bodies with bracket keys: line_items[0][price_data][unit_amount]. */
  const form = (body) => Object.fromEntries(new URLSearchParams(body));

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, base);
    const p = url.pathname;
    const body = req.method === 'GET' ? '' : await readBody(req);

    try {
      // ── QPay API ──
      if (p === '/v2/auth/token' && req.method === 'POST') {
        if (!/^Basic /.test(req.headers.authorization ?? '')) return json(res, 401, { error: 'NO_CREDENTIALS' });
        state.tokens++;
        return json(res, 200, {
          token_type: 'bearer',
          access_token: `sandbox-token-${state.tokens}`,
          refresh_token: 'sandbox-refresh',
          expires_in: Math.floor(Date.now() / 1000) + 3600,
          refresh_expires_in: Math.floor(Date.now() / 1000) + 86400,
        });
      }
      if (p.startsWith('/v2/')) {
        if (!/^Bearer sandbox-token-/.test(req.headers.authorization ?? '')) return json(res, 401, { error: 'AUTHENTICATION_FAILED' });
      }
      if (p === '/v2/invoice' && req.method === 'POST') {
        const b = JSON.parse(body);
        if (!b.invoice_code || !(b.amount > 0)) return json(res, 400, { error: 'INVALID_INVOICE' });
        const inv = { invoice_id: crypto.randomUUID(), status: 'OPEN', amount: b.amount, callback_url: b.callback_url, sender_invoice_no: b.sender_invoice_no, description: b.invoice_description };
        state.invoices.push(inv);
        const link = `${base}/qpay/pay/${inv.invoice_id}`;
        return json(res, 200, {
          invoice_id: inv.invoice_id,
          qr_text: `0002010102121531279404962794049600022310027138152045734530349654031005802MN5913GERSTAY TEST6011ULAANBAATAR62${inv.invoice_id.slice(0, 8)}`,
          qr_image: '',
          qPay_shortUrl: link,
          urls: [{ name: 'Sandbox bank', description: 'Sandbox bank (test)', logo: '', link }],
        });
      }
      if (p === '/v2/payment/check' && req.method === 'POST') {
        const b = JSON.parse(body);
        const inv = state.invoices.find((i) => i.invoice_id === b.object_id);
        if (!inv) return json(res, 404, { error: 'INVOICE_NOTFOUND' });
        const rows = inv.payment_id
          ? [{ payment_id: inv.payment_id, payment_status: 'PAID', payment_amount: String(inv.amount), payment_currency: 'MNT', payment_date: new Date().toISOString() }]
          : [];
        return json(res, 200, { count: rows.length, paid_amount: inv.payment_id ? inv.amount : 0, rows });
      }
      let m;
      if ((m = p.match(/^\/v2\/invoice\/([\w-]+)$/)) && req.method === 'DELETE') {
        const inv = state.invoices.find((i) => i.invoice_id === m[1]);
        if (inv && inv.status === 'OPEN') inv.status = 'CANCELLED';
        return json(res, 200, { success: true });
      }
      if ((m = p.match(/^\/v2\/payment\/refund\/(\w+)$/)) && req.method === 'DELETE') {
        const inv = state.invoices.find((i) => i.payment_id === m[1]);
        if (!inv || inv.status !== 'PAID') return json(res, 400, { error: 'PAYMENT_NOT_REFUNDABLE' });
        inv.status = 'REFUNDED';
        state.refunds.push({ provider: 'qpay', payment_id: m[1], amount: inv.amount });
        return json(res, 200, { success: true });
      }

      // ── "Bank app" page ──
      if ((m = p.match(/^\/qpay\/pay\/([\w-]+)$/))) {
        const inv = state.invoices.find((i) => i.invoice_id === m[1]);
        if (!inv) return html(res, 404, page('Not found', '<h1>Invoice not found</h1>'));
        if (req.method === 'POST') payInvoice(inv);
        return html(
          res,
          200,
          page(
            'Sandbox bank',
            `<span class="tag">TEST</span><h1>Sandbox bank</h1><p class="muted">${esc(inv.description ?? '')}</p><div class="amt">${money(inv.amount)}</div>
             ${inv.status === 'OPEN' ? `<form method="post"><button class="pay" type="submit">Pay with QPay</button></form>` : `<p><strong>${esc(inv.status)}</strong>. You can close this page and return to GERSTAY.</p>`}`,
          ),
        );
      }

      // ── Stripe API ──
      if (p.startsWith('/v1/')) {
        if (!/^Bearer sk_test_/.test(req.headers.authorization ?? '')) return stripeError(res, 401, 'Invalid API Key provided');
        const key = req.headers['idempotency-key'];
        if (key && req.method === 'POST' && idem.has(key)) return json(res, 200, idem.get(key));
        const remember = (obj) => {
          if (key && req.method === 'POST') idem.set(key, obj);
          return json(res, 200, obj);
        };

        if (p === '/v1/checkout/sessions' && req.method === 'POST') {
          const f = form(body);
          const amount = Number(f['line_items[0][price_data][unit_amount]']);
          if (!(amount > 0) || !f.success_url) return stripeError(res, 400, 'Missing amount or success_url');
          const s = {
            id: id('cs_test'),
            status: 'open',
            payment_status: 'unpaid',
            amount_total: amount * Number(f['line_items[0][quantity]'] ?? 1),
            currency: f['line_items[0][price_data][currency]'],
            name: f['line_items[0][price_data][product_data][name]'],
            client_reference_id: f.client_reference_id ?? null,
            customer_email: f.customer_email ?? null,
            payment_intent: null,
            metadata: { paymentId: f['metadata[paymentId]'], bookingCode: f['metadata[bookingCode]'] },
            success_url: f.success_url,
            cancel_url: f.cancel_url,
            expires_at: Number(f.expires_at ?? 0),
            refunded: 0,
          };
          state.sessions.push(s);
          return remember(sessionObject(s));
        }
        if ((m = p.match(/^\/v1\/checkout\/sessions\/(cs_test_\w+)$/)) && req.method === 'GET') {
          const s = state.sessions.find((x) => x.id === m[1]);
          return s ? json(res, 200, sessionObject(s)) : stripeError(res, 404, 'No such checkout.session');
        }
        if ((m = p.match(/^\/v1\/checkout\/sessions\/(cs_test_\w+)\/expire$/)) && req.method === 'POST') {
          const s = state.sessions.find((x) => x.id === m[1]);
          if (!s) return stripeError(res, 404, 'No such checkout.session');
          if (s.status !== 'open') return stripeError(res, 400, 'Only open sessions can be expired');
          s.status = 'expired';
          return remember(sessionObject(s));
        }
        if (p === '/v1/refunds' && req.method === 'POST') {
          const f = form(body);
          const s = state.sessions.find((x) => x.payment_intent === f.payment_intent);
          if (!s) return stripeError(res, 404, 'No such payment_intent');
          const amount = Number(f.amount ?? s.amount_total - s.refunded);
          if (amount > s.amount_total - s.refunded) return stripeError(res, 400, 'Refund exceeds charge');
          s.refunded += amount;
          const refund = { id: id('re'), object: 'refund', amount, currency: s.currency, payment_intent: s.payment_intent, status: 'succeeded' };
          state.refunds.push({ provider: 'stripe', payment_intent: s.payment_intent, amount, id: refund.id });
          return remember(refund);
        }
        return stripeError(res, 404, `Unrecognized request URL (${req.method}: ${p})`);
      }

      // ── "Stripe Checkout" page ──
      if ((m = p.match(/^\/stripe\/pay\/(cs_test_\w+)$/))) {
        const s = state.sessions.find((x) => x.id === m[1]);
        if (!s) return html(res, 404, page('Not found', '<h1>Session not found</h1>'));
        if (req.method === 'POST') {
          if (s.status === 'open') await paySession(s);
          res.writeHead(303, { Location: s.success_url.replace('{CHECKOUT_SESSION_ID}', s.id) });
          return res.end();
        }
        return html(
          res,
          200,
          page(
            'Checkout (test)',
            `<span class="tag">TEST MODE</span><h1>${esc(s.name ?? 'Booking')}</h1><p class="muted">${esc(s.customer_email ?? '')}</p>
             <div class="amt">${money(s.amount_total / 100)}</div>
             ${s.status === 'open' ? `<form method="post"><button class="pay" type="submit" data-testid="stripe-pay">Pay</button><a class="btn cancel" href="${esc(s.cancel_url)}">Back</a></form>` : `<p>This session is ${esc(s.status)}.</p>`}`,
          ),
        );
      }

      // ── Test helpers ──
      if (p === '/__test/state') return json(res, 200, state);
      if (p === '/__test/reset' && req.method === 'POST') {
        Object.assign(state, { invoices: [], sessions: [], refunds: [], webhooks: [], callbacks: [] });
        idem.clear();
        return json(res, 200, { ok: true });
      }
      if (p === '/__test/qpay/pay' && req.method === 'POST') {
        const which = url.searchParams.get('invoice') ?? 'latest';
        const inv = which === 'latest' ? state.invoices.filter((i) => i.status === 'OPEN').at(-1) : state.invoices.find((i) => i.invoice_id === which);
        if (!inv) return json(res, 404, { error: 'no open invoice' });
        payInvoice(inv, { callback: url.searchParams.get('callback') !== '0' });
        return json(res, 200, inv);
      }
      if (p === '/__test/stripe/pay' && req.method === 'POST') {
        const which = url.searchParams.get('session') ?? 'latest';
        const s = which === 'latest' ? state.sessions.filter((x) => x.status === 'open').at(-1) : state.sessions.find((x) => x.id === which);
        if (!s) return json(res, 404, { error: 'no open session' });
        await paySession(s, { webhook: url.searchParams.get('webhook') !== '0' });
        return json(res, 200, sessionObject(s));
      }
      json(res, 404, { error: 'not found' });
    } catch (e) {
      json(res, 500, { error: String(e) });
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, state, base, close: () => server.close() }));
  });
}

module.exports = { start };

if (require.main === module) {
  start().then(({ base }) => {
    console.log(`Payment sandbox on ${base}. Start the app with: npm run dev:payments (or npm run start:test)`);
  });
}
