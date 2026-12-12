import { sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/server/db";
import { syncPayment } from "@/server/payments/service";
import { parseStripeWebhook, stripeConfigured } from "@/server/payments/stripe";

// Stripe webhook. The signature proves Stripe sent it; the event only tells us
// which payment to re-check, and syncPayment asks Stripe for the truth. Each
// event id is recorded once, so retries and duplicates are harmless.

const HANDLED = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
]);

export async function POST(request: NextRequest) {
  if (!stripeConfigured()) return NextResponse.json({ error: "not configured" }, { status: 404 });

  const body = await request.text();
  let event;
  try {
    event = parseStripeWebhook(body, request.headers.get("stripe-signature"));
  } catch {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  if (!HANDLED.has(event.type)) return NextResponse.json({ received: true });

  const db = getDb();
  const fresh = await db.execute(sql`
    INSERT INTO webhook_events (provider, event_id, payload)
    VALUES ('stripe', ${event.id}, ${JSON.stringify({ type: event.type, object: (event.data.object as { id?: string }).id })}::jsonb)
    ON CONFLICT (provider, event_id) DO UPDATE SET received_at = webhook_events.received_at
    RETURNING processed_at`);
  if (fresh[0]?.processed_at) return NextResponse.json({ received: true, duplicate: true });

  const session = event.data.object as { id: string; client_reference_id?: string | null };
  const [payment] = await db.execute<{ id: string }>(sql`
    SELECT id FROM payments WHERE provider = 'stripe' AND provider_ref = ${session.id}`);
  if (payment) {
    const state = await syncPayment(payment.id);
    // Stripe retries on non-2xx; "pending" right after completion means Stripe
    // couldn't be reached to confirm, so ask for a retry.
    if (state === "pending" && event.type !== "checkout.session.expired") {
      return NextResponse.json({ retry: true }, { status: 503 });
    }
  }
  await db.execute(sql`
    UPDATE webhook_events SET processed_at = now() WHERE provider = 'stripe' AND event_id = ${event.id}`);
  return NextResponse.json({ received: true });
}
