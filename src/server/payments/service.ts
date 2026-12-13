import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { after } from "next/server";
import type { Locale } from "@/i18n/routing";
import { appUrl } from "@/server/app-url";
import { cancelBooking, cancelUnavailable, confirmPaidBooking, type CancelBy } from "@/server/booking/core";
import { getDb } from "@/server/db";
import { sendBookingEmails } from "@/server/email/booking";
import { qpay, qpayConfigured } from "./qpay";
import { stripe, stripeConfigured } from "./stripe";
import type { CreatedPayment, PaymentProvider, ProviderId } from "./types";
import { log } from "@/server/log";

const providers: Record<ProviderId, PaymentProvider> = { qpay, stripe };

/** Providers with credentials on this server, in the order checkout offers them. */
export function enabledProviders(): ProviderId[] {
  return [qpayConfigured() && ("qpay" as const), stripeConfigured() && ("stripe" as const)].filter(
    (p): p is ProviderId => Boolean(p),
  );
}

/** Signs QPay callback URLs, so only QPay (who got the URL from us) can trigger a check. */
export const callbackToken = (paymentId: string) =>
  createHmac("sha256", process.env.AUTH_SECRET || "gerstay-dev-secret").update(`payment:${paymentId}`).digest("base64url");

export function validCallbackToken(paymentId: string, token: string | null): boolean {
  if (!token) return false;
  const a = Buffer.from(callbackToken(paymentId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ── Starting a payment ─────────────────────────────────────────────

export type StartResult =
  | ({ ok: true; paymentId: string } & Omit<CreatedPayment, "providerRef">)
  | { ok: false; error: "notPayable" | "expired" | "unavailable" | "provider" };

/**
 * Creates (or reuses) the QPay invoice / Stripe session for an unpaid booking.
 * One open payment per booking and provider; switching provider opens another.
 */
export async function startPayment(bookingId: string, providerId: ProviderId): Promise<StartResult> {
  if (!enabledProviders().includes(providerId)) return { ok: false, error: "unavailable" };
  const db = getDb();
  const [b] = await db.execute<{
    id: string;
    code: string;
    status: string;
    holdExpiresAt: string | null;
    totalMnt: number;
    locale: Locale;
    email: string | null;
    name: string;
    checkIn: string;
    checkOut: string;
  }>(sql`
    SELECT b.id, b.code, b.status, b.hold_expires_at AS "holdExpiresAt", b.total_mnt AS "totalMnt", b.locale,
           b.guest_contact->>'email' AS email, b.check_in::text AS "checkIn", b.check_out::text AS "checkOut",
           coalesce((SELECT t.name FROM property_translations t WHERE t.property_id = b.property_id
                     ORDER BY (t.locale = b.locale) DESC, (t.locale = 'en') DESC LIMIT 1), 'GERSTAY stay') AS name
    FROM bookings b WHERE b.id = ${bookingId}`);
  if (!b || b.status !== "pending_payment") return { ok: false, error: "notPayable" };
  if (!b.holdExpiresAt || new Date(b.holdExpiresAt) <= new Date()) return { ok: false, error: "expired" };

  const [open] = await db.execute<{ id: string; raw: { created?: CreatedPayment } | null }>(sql`
    SELECT id, raw_last_event AS raw FROM payments
    WHERE booking_id = ${bookingId} AND provider = ${providerId} AND status IN ('initiated', 'pending')
      AND provider_ref IS NOT NULL
    ORDER BY created_at DESC LIMIT 1`);
  if (open?.raw?.created) {
    const { redirectUrl, qr } = open.raw.created;
    return { ok: true, paymentId: open.id, redirectUrl, qr };
  }

  const [{ n }] = (await db.execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM payments WHERE booking_id = ${bookingId}`,
  )) as unknown as [{ n: number }];
  const idempotencyKey = `${bookingId}:${providerId}:${n + 1}`;
  const [payment] = await db.execute<{ id: string }>(sql`
    INSERT INTO payments (booking_id, provider, amount, currency, status, idempotency_key)
    VALUES (${bookingId}, ${providerId}, ${b.totalMnt}, 'MNT', 'initiated', ${idempotencyKey})
    RETURNING id`);
  const paymentId = payment!.id;
  const returnUrl = `${appUrl()}/${b.locale}/checkout/${b.code}`;

  try {
    const created = await providers[providerId].createPayment({
      paymentId,
      idempotencyKey,
      bookingCode: b.code,
      amountMnt: b.totalMnt,
      description: `${b.name} · ${b.checkIn} → ${b.checkOut} · ${b.code}`,
      locale: b.locale,
      customerEmail: b.email ?? undefined,
      callbackUrl: `${appUrl()}/api/payments/qpay/callback?payment=${paymentId}&token=${callbackToken(paymentId)}`,
      successUrl: `${returnUrl}?return=${providerId}`,
      cancelUrl: returnUrl,
      expiresAt: new Date(b.holdExpiresAt),
    });
    await db.execute(sql`
      UPDATE payments SET provider_ref = ${created.providerRef}, status = 'pending',
             raw_last_event = ${JSON.stringify({ created })}::jsonb, updated_at = now()
      WHERE id = ${paymentId}`);
    return { ok: true, paymentId, redirectUrl: created.redirectUrl, qr: created.qr };
  } catch (e) {
    log.error("payment.create_failed", { provider: providerId, err: e instanceof Error ? e.message : String(e) });
    await db.execute(sql`UPDATE payments SET status = 'failed', updated_at = now() WHERE id = ${paymentId}`);
    return { ok: false, error: "provider" };
  }
}

// ── Checking a payment ─────────────────────────────────────────────

export type SyncState = "paid" | "pending" | "failed" | "refunded" | "unknown";

/**
 * Asks the provider for a payment's status and applies it: confirms the
 * booking, or refunds when the booking can no longer be confirmed (the hold
 * lapsed and the rooms sold, the guest cancelled, or another payment won).
 * Idempotent: webhooks, callbacks and polling may all call it at once.
 */
export async function syncPayment(paymentId: string): Promise<SyncState> {
  const db = getDb();
  const [p] = await db.execute<{
    id: string;
    bookingId: string;
    provider: ProviderId;
    providerRef: string | null;
    status: string;
    amount: number;
  }>(sql`
    SELECT id, booking_id AS "bookingId", provider, provider_ref AS "providerRef", status, amount
    FROM payments WHERE id = ${paymentId}`);
  if (!p || !p.providerRef) return "unknown";
  if (p.status === "succeeded") return "paid";
  if (p.status === "refunded" || p.status === "partially_refunded") return "refunded";

  let verified;
  try {
    verified = await providers[p.provider].verifyPayment({ providerRef: p.providerRef });
  } catch (e) {
    log.error("payment.check_failed", { provider: p.provider, paymentId: p.id, err: e instanceof Error ? e.message : String(e) });
    return "pending";
  }

  if (verified.status === "pending") return "pending";
  if (verified.status === "failed") {
    await db.execute(sql`
      UPDATE payments SET status = 'failed', raw_last_event = raw_last_event || ${JSON.stringify({ last: verified.raw })}::jsonb,
             updated_at = now()
      WHERE id = ${paymentId} AND status IN ('initiated', 'pending')`);
    return "failed";
  }
  if (verified.paidMnt != null && verified.paidMnt < p.amount) {
    log.error("payment.underpaid", { provider: p.provider, paymentId, paidMnt: verified.paidMnt, expectedMnt: p.amount });
    return "pending";
  }

  const result = await db.transaction(async (tx) => {
    const [locked] = await tx.execute<{ status: string }>(sql`SELECT status FROM payments WHERE id = ${paymentId} FOR UPDATE`);
    if (locked?.status === "succeeded") return null; // someone else applied it
    await tx.execute(sql`
      UPDATE payments SET status = 'succeeded', paid_at = now(), provider_payment_id = ${verified.providerPaymentId ?? null},
             raw_last_event = coalesce(raw_last_event, '{}'::jsonb) || ${JSON.stringify({ last: verified.raw })}::jsonb,
             updated_at = now()
      WHERE id = ${paymentId}`);
    const outcome = await confirmPaidBooking(tx, p.bookingId);
    if (outcome === "unavailable") await cancelUnavailable(tx, p.bookingId);
    let refundId: string | null = null;
    if (outcome !== "confirmed") {
      const [r] = await tx.execute<{ id: string }>(sql`
        INSERT INTO refunds (payment_id, amount, reason, status)
        VALUES (${paymentId}, ${p.amount}, ${`auto_${outcome}`}, 'pending') RETURNING id`);
      refundId = r!.id;
    }
    return { outcome, refundId };
  });

  if (!result) return "paid";
  if (result.outcome === "confirmed") {
    after(async () => {
      await cancelOpenPayments(p.bookingId);
      await sendBookingEmails("confirmed", p.bookingId);
    });
    return "paid";
  }
  await executeRefund(result.refundId!);
  if (result.outcome === "unavailable") after(() => sendBookingEmails("unavailable", p.bookingId));
  return "refunded";
}

/** Checks every open payment of a booking (the checkout page polls this). */
export async function syncBookingPayments(bookingId: string): Promise<SyncState> {
  const open = await getDb().execute<{ id: string }>(sql`
    SELECT id FROM payments WHERE booking_id = ${bookingId} AND status IN ('initiated', 'pending') AND provider_ref IS NOT NULL
    ORDER BY created_at DESC`);
  let state: SyncState = "pending";
  for (const { id } of open) {
    const s = await syncPayment(id);
    if (s === "paid" || s === "refunded") state = s;
  }
  return state;
}

/** Stops other invoices/sessions of a booking from being paid (after it's confirmed or cancelled). */
async function cancelOpenPayments(bookingId: string) {
  const open = await getDb().execute<{ id: string; provider: ProviderId; providerRef: string }>(sql`
    SELECT id, provider, provider_ref AS "providerRef" FROM payments
    WHERE booking_id = ${bookingId} AND status IN ('initiated', 'pending') AND provider_ref IS NOT NULL`);
  for (const p of open) {
    // Paid in the meantime? syncPayment refunds it, since the booking is no longer payable.
    if ((await syncPayment(p.id)) !== "pending") continue;
    await providers[p.provider].cancel({ providerRef: p.providerRef });
    await getDb().execute(sql`
      UPDATE payments SET status = 'failed', updated_at = now() WHERE id = ${p.id} AND status IN ('initiated', 'pending')`);
  }
}

// ── Refunds ────────────────────────────────────────────────────────

export type RefundState = "succeeded" | "pending" | "manual" | "failed";

/** Sends a pending refund to the provider and records the result. */
export async function executeRefund(refundId: string): Promise<RefundState> {
  const db = getDb();
  const [r] = await db.execute<{
    amount: number;
    status: string;
    paymentId: string;
    provider: ProviderId;
    providerRef: string;
    providerPaymentId: string | null;
    paid: number;
  }>(sql`
    SELECT r.amount, r.status, p.id AS "paymentId", p.provider, p.provider_ref AS "providerRef",
           p.provider_payment_id AS "providerPaymentId", p.amount AS paid
    FROM refunds r JOIN payments p ON p.id = r.payment_id WHERE r.id = ${refundId}`);
  if (!r) return "failed";
  if (r.status !== "pending") return r.status as RefundState;
  if (!r.providerPaymentId) return "manual";

  const outcome = await providers[r.provider].refund({
    refundId,
    providerRef: r.providerRef,
    providerPaymentId: r.providerPaymentId,
    amountMnt: r.amount,
    paidMnt: r.paid,
    callbackUrl: `${appUrl()}/api/payments/qpay/callback?refund=${refundId}`,
  });
  if (outcome.status === "manual") {
    log.warn("refund.manual_needed", { refundId, provider: r.provider, amountMnt: r.amount });
    return "manual";
  }
  if (outcome.status === "failed") {
    log.error("refund.failed", { refundId, raw: outcome.raw });
    await db.execute(sql`UPDATE refunds SET status = 'failed' WHERE id = ${refundId}`);
    return "failed";
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      UPDATE refunds SET status = ${outcome.status === "succeeded" ? "succeeded" : "pending"},
             provider_ref = ${outcome.providerRef ?? null}
      WHERE id = ${refundId}`);
    // The money is on its way once the provider accepts the refund.
    await tx.execute(sql`
      UPDATE payments p SET status = CASE WHEN x.total >= p.amount THEN 'refunded'::payment_status
                                          ELSE 'partially_refunded'::payment_status END,
             updated_at = now()
      FROM (SELECT coalesce(sum(amount), 0)::int AS total FROM refunds
            WHERE payment_id = ${r.paymentId} AND (status = 'succeeded' OR provider_ref IS NOT NULL)) x
      WHERE p.id = ${r.paymentId}`);
  });
  return outcome.status;
}

// ── Cancellation ───────────────────────────────────────────────────

/** Cancels a booking, refunds what the policy allows and emails both sides. */
export async function cancelAndRefund(bookingId: string, by: CancelBy) {
  const result = await cancelBooking(bookingId, by);
  if (!result.ok) return result;
  const refund = result.refundId ? await executeRefund(result.refundId) : null;
  after(async () => {
    await cancelOpenPayments(bookingId);
    if (result.wasConfirmed) await sendBookingEmails("cancelled", bookingId);
  });
  return { ...result, refund };
}
