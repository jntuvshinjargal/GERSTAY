import { char, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { bookings } from "./bookings";
import { paymentProviderEnum, paymentStatusEnum, refundStatusEnum } from "./enums";
import { timestamps } from "./users";

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    provider: paymentProviderEnum("provider").notNull(),
    /** QPay invoice_id / Stripe Checkout Session id: what we created. */
    providerRef: text("provider_ref").unique(),
    /** QPay payment_id / Stripe PaymentIntent id: what was paid. Refunds use it. */
    providerPaymentId: text("provider_payment_id"),
    /** Amount in the currency's minor units (MNT: whole tögrög). */
    amount: integer("amount").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    status: paymentStatusEnum("status").notNull().default("initiated"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    rawLastEvent: jsonb("raw_last_event"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("payments_booking_idx").on(t.bookingId)],
);

export const refunds = pgTable("refunds", {
  id: uuid("id").primaryKey().defaultRandom(),
  paymentId: uuid("payment_id")
    .notNull()
    .references(() => payments.id, { onDelete: "restrict" }),
  amount: integer("amount").notNull(),
  reason: text("reason"),
  status: refundStatusEnum("status").notNull().default("pending"),
  providerRef: text("provider_ref"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Deduplicates provider webhooks so each event is applied once. */
export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: paymentProviderEnum("provider").notNull(),
    eventId: text("event_id").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("webhook_events_provider_event_idx").on(t.provider, t.eventId)],
);
