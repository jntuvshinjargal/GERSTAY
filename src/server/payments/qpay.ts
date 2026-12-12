import "server-only";
import { z } from "zod";
import { ProviderError, type PaymentProvider } from "./types";

/*
 * QPay merchant API v2 (Mongolian banks). Flow: create an invoice → show its
 * QR code and bank-app links → QPay calls our callback when someone pays →
 * we confirm through /v2/payment/check (the callback is only a signal).
 *
 * Env: QPAY_BASE_URL (sandbox: https://merchant-sandbox.qpay.mn),
 * QPAY_CLIENT_ID, QPAY_CLIENT_SECRET, QPAY_INVOICE_CODE.
 */

const base = () => (process.env.QPAY_BASE_URL || "https://merchant.qpay.mn").replace(/\/$/, "");

export const qpayConfigured = () =>
  Boolean(process.env.QPAY_CLIENT_ID && process.env.QPAY_CLIENT_SECRET && process.env.QPAY_INVOICE_CODE);

const tokenSchema = z.object({ access_token: z.string(), expires_in: z.number().optional() });
const invoiceSchema = z.object({
  invoice_id: z.string(),
  qr_text: z.string(),
  qPay_shortUrl: z.string().optional(),
  urls: z
    .array(z.object({ name: z.string(), description: z.string().default(""), logo: z.string().default(""), link: z.string() }))
    .default([]),
});
const checkSchema = z.object({
  count: z.number().default(0),
  paid_amount: z.number().optional(),
  rows: z
    .array(
      z.object({
        payment_id: z.union([z.string(), z.number()]).transform(String),
        payment_status: z.string(),
        payment_amount: z.union([z.string(), z.number()]).transform(Number).optional(),
      }),
    )
    .default([]),
});

// One token per server process, refreshed a minute before it lapses.
const cache = globalThis as unknown as { qpayToken?: { value: string; until: number } };

async function token(): Promise<string> {
  if (cache.qpayToken && cache.qpayToken.until > Date.now()) return cache.qpayToken.value;
  const basic = Buffer.from(`${process.env.QPAY_CLIENT_ID}:${process.env.QPAY_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(`${base()}/v2/auth/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new ProviderError("qpay", `auth failed: HTTP ${res.status}`, res.status);
  const body = tokenSchema.parse(await res.json());
  // QPay sends expires_in as a Unix time in seconds; treat small values as a duration.
  const exp = body.expires_in ?? 0;
  const until = exp > 1e9 ? exp * 1000 : Date.now() + (exp || 3600) * 1000;
  cache.qpayToken = { value: body.access_token, until: until - 60_000 };
  return body.access_token;
}

async function call(method: "POST" | "DELETE", path: string, body?: unknown, retry = true): Promise<unknown> {
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401 && retry) {
    cache.qpayToken = undefined;
    return call(method, path, body, false);
  }
  const text = await res.text();
  if (!res.ok) throw new ProviderError("qpay", `${method} ${path}: HTTP ${res.status} ${text.slice(0, 200)}`, res.status);
  return text ? JSON.parse(text) : {};
}

export const qpay: PaymentProvider = {
  id: "qpay",

  async createPayment(p) {
    const raw = await call("POST", "/v2/invoice", {
      invoice_code: process.env.QPAY_INVOICE_CODE,
      sender_invoice_no: p.paymentId,
      invoice_receiver_code: p.customerEmail ?? "guest",
      invoice_description: p.description.slice(0, 255),
      amount: p.amountMnt,
      callback_url: p.callbackUrl,
    });
    const inv = invoiceSchema.parse(raw);
    return { providerRef: inv.invoice_id, qr: { text: inv.qr_text, shortUrl: inv.qPay_shortUrl, links: inv.urls } };
  },

  async verifyPayment({ providerRef }) {
    const raw = await call("POST", "/v2/payment/check", {
      object_type: "INVOICE",
      object_id: providerRef,
      offset: { page_number: 1, page_limit: 100 },
    });
    const check = checkSchema.parse(raw);
    const paid = check.rows.find((r) => r.payment_status === "PAID");
    if (!paid) {
      const failed = check.rows.length > 0 && check.rows.every((r) => r.payment_status === "FAILED");
      return { status: failed ? "failed" : "pending", raw };
    }
    return {
      status: "paid",
      providerPaymentId: paid.payment_id,
      paidMnt: check.paid_amount ?? paid.payment_amount,
      raw,
    };
  },

  async refund(p) {
    // QPay v2 refunds a payment in full; a partial refund goes to staff.
    if (p.amountMnt < p.paidMnt) return { status: "manual" };
    try {
      const raw = await call("DELETE", `/v2/payment/refund/${encodeURIComponent(p.providerPaymentId)}`, {
        callback_url: p.callbackUrl,
        note: `GERSTAY refund ${p.refundId}`,
      });
      return { status: "succeeded", providerRef: p.providerPaymentId, raw };
    } catch (e) {
      return { status: "failed", raw: { error: String(e) } };
    }
  },

  async cancel({ providerRef }) {
    await call("DELETE", `/v2/invoice/${encodeURIComponent(providerRef)}`).catch(() => {});
  },
};
