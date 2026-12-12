import type { Locale } from "@/i18n/routing";

export type ProviderId = "qpay" | "stripe";

/** A bank-app link QPay returns with each invoice (Khan Bank, Golomt, …). */
export type BankLink = { name: string; description: string; logo: string; link: string };

export type CreatedPayment = {
  /** QPay invoice_id / Stripe Checkout Session id. */
  providerRef: string;
  /** Stripe: the hosted checkout page. */
  redirectUrl?: string;
  /** QPay: what the QR code encodes, plus bank-app deeplinks. */
  qr?: { text: string; shortUrl?: string; links: BankLink[] };
};

export type VerifiedPayment = {
  status: "paid" | "pending" | "failed";
  /** QPay payment_id / Stripe PaymentIntent id, once paid. */
  providerPaymentId?: string;
  /** Amount received in whole tögrög, when the provider reports it. */
  paidMnt?: number;
  raw: unknown;
};

export type RefundOutcome =
  | { status: "succeeded" | "pending"; providerRef?: string; raw: unknown }
  /** The provider can't refund this automatically (e.g. a partial QPay refund): handled by staff. */
  | { status: "manual"; raw?: unknown }
  | { status: "failed"; raw: unknown };

export interface PaymentProvider {
  id: ProviderId;
  createPayment(p: {
    paymentId: string;
    idempotencyKey: string;
    bookingCode: string;
    amountMnt: number;
    description: string;
    locale: Locale;
    customerEmail?: string;
    /** Server-to-server notification URL (QPay callback). */
    callbackUrl: string;
    /** Where the guest returns after paying / giving up (Stripe). */
    successUrl: string;
    cancelUrl: string;
    expiresAt: Date;
  }): Promise<CreatedPayment>;
  /** The source of truth: webhooks and callbacks only tell us to ask. */
  verifyPayment(p: { providerRef: string }): Promise<VerifiedPayment>;
  refund(p: {
    refundId: string;
    providerRef: string;
    providerPaymentId: string;
    amountMnt: number;
    paidMnt: number;
    callbackUrl: string;
  }): Promise<RefundOutcome>;
  /** Best effort: stop an unpaid invoice/session from being paid later. */
  cancel(p: { providerRef: string }): Promise<void>;
}

export class ProviderError extends Error {
  constructor(
    public provider: ProviderId,
    message: string,
    public status?: number,
  ) {
    super(`[${provider}] ${message}`);
  }
}
