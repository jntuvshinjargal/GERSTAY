import "server-only";
import Stripe from "stripe";
import type { Locale } from "@/i18n/routing";
import type { PaymentProvider } from "./types";

/*
 * Stripe Checkout (hosted page) for international guests. Charges in MNT, and
 * lets Stripe offer whichever methods the account has enabled (cards, Apple and
 * Google Pay, Alipay, WeChat Pay where the currency allows).
 *
 * Env: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET. STRIPE_API_BASE points the SDK
 * at another host (the test stand-in), e.g. http://127.0.0.1:4020.
 */

/** Stripe counts MNT in 1/100 tögrög. Prices here are whole tögrög. */
const MINOR = 100;

export const stripeConfigured = () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);

const holder = globalThis as unknown as { gerstayStripe?: Stripe };

export function stripeClient(): Stripe {
  if (!holder.gerstayStripe) {
    const override = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
    holder.gerstayStripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      maxNetworkRetries: 2,
      timeout: 15_000,
      telemetry: false,
      appInfo: { name: "GERSTAY" },
      ...(override && {
        host: override.hostname,
        port: override.port || (override.protocol === "https:" ? 443 : 80),
        protocol: override.protocol.replace(":", "") as "http" | "https",
      }),
    });
  }
  return holder.gerstayStripe;
}

const checkoutLocale = (locale: Locale) => (locale === "zh" ? "zh" : locale === "en" ? "en" : "auto");

const intentId = (pi: string | Stripe.PaymentIntent | null) => (typeof pi === "string" ? pi : (pi?.id ?? undefined));

export const stripe: PaymentProvider = {
  id: "stripe",

  async createPayment(p) {
    // Checkout sessions must live at least 30 minutes; a paid session after the
    // hold lapses is still confirmed if the rooms are free, or refunded.
    const expiresAt = Math.max(p.expiresAt.getTime(), Date.now() + 31 * 60_000);
    const session = await stripeClient().checkout.sessions.create(
      {
        mode: "payment",
        client_reference_id: p.paymentId,
        customer_email: p.customerEmail,
        locale: checkoutLocale(p.locale),
        line_items: [
          {
            quantity: 1,
            price_data: { currency: "mnt", unit_amount: p.amountMnt * MINOR, product_data: { name: p.description } },
          },
        ],
        success_url: p.successUrl,
        cancel_url: p.cancelUrl,
        expires_at: Math.floor(expiresAt / 1000),
        metadata: { paymentId: p.paymentId, bookingCode: p.bookingCode },
        payment_intent_data: { metadata: { paymentId: p.paymentId, bookingCode: p.bookingCode } },
      },
      { idempotencyKey: p.idempotencyKey },
    );
    return { providerRef: session.id, redirectUrl: session.url ?? undefined };
  },

  async verifyPayment({ providerRef }) {
    const session = await stripeClient().checkout.sessions.retrieve(providerRef);
    if (session.payment_status === "paid") {
      return {
        status: "paid",
        providerPaymentId: intentId(session.payment_intent),
        paidMnt: session.amount_total == null ? undefined : session.amount_total / MINOR,
        raw: { id: session.id, status: session.status, payment_status: session.payment_status },
      };
    }
    return {
      status: session.status === "expired" ? "failed" : "pending",
      raw: { id: session.id, status: session.status, payment_status: session.payment_status },
    };
  },

  async refund(p) {
    try {
      const refund = await stripeClient().refunds.create(
        { payment_intent: p.providerPaymentId, amount: p.amountMnt * MINOR, metadata: { refundId: p.refundId } },
        { idempotencyKey: `refund:${p.refundId}` },
      );
      const status = refund.status === "succeeded" ? "succeeded" : refund.status === "failed" ? "failed" : "pending";
      return { status, providerRef: refund.id, raw: { id: refund.id, status: refund.status } } as const;
    } catch (e) {
      return { status: "failed", raw: { error: String(e) } };
    }
  },

  async cancel({ providerRef }) {
    await stripeClient()
      .checkout.sessions.expire(providerRef)
      .catch(() => {});
  },
};

/** Verifies a webhook's signature and parses it. Throws when it doesn't match. */
export function parseStripeWebhook(rawBody: string, signature: string | null): Stripe.Event {
  return stripeClient().webhooks.constructEvent(rawBody, signature ?? "", process.env.STRIPE_WEBHOOK_SECRET!);
}
