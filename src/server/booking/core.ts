import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HOLD_MINUTES, MAX_OPEN_HOLDS, refundQuote, type CancellationPolicy } from "@/lib/booking/policy";
import { todayInMongolia } from "@/lib/listing/dates";
import { MAX_GUESTS, MAX_NIGHTS, MAX_UNITS } from "@/lib/search/params";
import type { Locale } from "@/i18n/routing";
import { getDb } from "@/server/db";

/*
 * Inventory moves between three counters on inventory_days:
 *   free ──hold──► units_held ──pay──► units_booked
 *   held ──expire/cancel──► free, booked ──cancel──► free
 * Every move runs in a transaction that locks the rows it touches, and the
 * table's CHECK (held + booked <= total) makes overselling impossible even if
 * two requests race. This module has no Next.js imports so scripts and tests
 * can call it directly.
 */

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** GS-7K2Q9M: no 0/O or 1/I, so it reads well over the phone. */
export const newBookingCode = () => "GS-" + Array.from(randomBytes(6), (b) => CODE_ALPHABET[b % 32]).join("");

const pgCode = (e: unknown): string | undefined => {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code ?? err?.cause?.code;
};

/** Retries deadlocks and serialization failures, which concurrent holds can hit. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const code = pgCode(e);
      if (i >= attempts || (code !== "40P01" && code !== "40001")) throw e;
      await new Promise((r) => setTimeout(r, 20 * i + Math.random() * 30));
    }
  }
}

const nightsBetween = (checkIn: string, checkOut: string) =>
  Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);

// ── Holds ──────────────────────────────────────────────────────────

export type HoldInput = {
  touristId: string;
  propertyId: string;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  contact: { name: string; email: string; phone?: string };
  specialRequests?: string;
  locale: Locale;
};

export type HoldError =
  | "notFound"
  | "invalidDates"
  | "tooManyGuests"
  | "minNights"
  | "offSeason"
  | "closed"
  | "soldOut"
  | "tooManyHolds";

export type HoldResult = { ok: true; bookingId: string; code: string } | { ok: false; error: HoldError };

/**
 * Reserves the rooms for HOLD_MINUTES and creates an unpaid booking. The price
 * is recomputed here from inventory, never taken from the client.
 */
export async function createHold(input: HoldInput, now = new Date()): Promise<HoldResult> {
  const nights = nightsBetween(input.checkIn, input.checkOut);
  if (!(nights >= 1 && nights <= MAX_NIGHTS) || input.checkIn < todayInMongolia(now)) return { ok: false, error: "invalidDates" };
  if (!(input.guests >= 1 && input.guests <= MAX_GUESTS)) return { ok: false, error: "tooManyGuests" };

  // Free up rooms whose holds have lapsed before counting what's left.
  await releaseExpiredHolds();

  return withRetry(() =>
    getDb().transaction(async (tx) => {
      const [room] = await tx.execute<{
        maxGuests: number;
        totalUnits: number;
        minNights: number;
        basePrice: number;
        inSeason: boolean;
      }>(sql`
        SELECT r.max_guests AS "maxGuests", r.total_units AS "totalUnits", r.min_nights AS "minNights",
               r.base_price_mnt AS "basePrice",
               bool_and(gerstay_in_season(n::date, p.season_start_month, p.season_end_month)) AS "inSeason"
        FROM room_types r
        JOIN properties p ON p.id = r.property_id
        CROSS JOIN generate_series(${input.checkIn}::date, ${input.checkOut}::date - 1, interval '1 day') AS n
        WHERE r.id = ${input.roomTypeId} AND r.property_id = ${input.propertyId}
          AND r.is_active AND p.status = 'published'
        GROUP BY r.id`);
      if (!room) return { ok: false, error: "notFound" } as const;

      const units = Math.ceil(input.guests / room.maxGuests);
      if (units > Math.min(MAX_UNITS, room.totalUnits)) return { ok: false, error: "tooManyGuests" } as const;
      if (nights < room.minNights) return { ok: false, error: "minNights" } as const;
      if (!room.inSeason) return { ok: false, error: "offSeason" } as const;

      const [open] = await tx.execute<{ n: number }>(sql`
        SELECT count(*)::int AS n FROM bookings
        WHERE tourist_id = ${input.touristId} AND status = 'pending_payment' AND hold_expires_at > now()`);
      if ((open?.n ?? 0) >= MAX_OPEN_HOLDS) return { ok: false, error: "tooManyHolds" } as const;

      // Nights without a row have full stock; create them so they can be locked.
      await tx.execute(sql`
        INSERT INTO inventory_days (room_type_id, date, units_total)
        SELECT ${input.roomTypeId}::uuid, d::date, ${room.totalUnits}::smallint
        FROM generate_series(${input.checkIn}::date, ${input.checkOut}::date - 1, interval '1 day') AS d
        ON CONFLICT DO NOTHING`);
      const days = await tx.execute<{
        date: string;
        free: number;
        price: number | null;
        closed: boolean;
      }>(sql`
        SELECT date::text AS date, units_total - units_held - units_booked AS free,
               price_mnt AS price, is_closed AS closed
        FROM inventory_days
        WHERE room_type_id = ${input.roomTypeId} AND date >= ${input.checkIn} AND date < ${input.checkOut}
        ORDER BY date
        FOR UPDATE`);
      if (days.length !== nights) return { ok: false, error: "notFound" } as const;
      if (days.some((d) => d.closed)) return { ok: false, error: "closed" } as const;
      if (days.some((d) => d.free < units)) return { ok: false, error: "soldOut" } as const;

      await tx.execute(sql`
        UPDATE inventory_days SET units_held = units_held + ${units}
        WHERE room_type_id = ${input.roomTypeId} AND date >= ${input.checkIn} AND date < ${input.checkOut}`);

      const nightlyPrices = days.map((d) => ({ date: d.date, priceMnt: d.price ?? room.basePrice }));
      const lineTotal = units * nightlyPrices.reduce((sum, n) => sum + n.priceMnt, 0);
      const holdUntil = new Date(now.getTime() + HOLD_MINUTES * 60_000);

      for (let attempt = 0; ; attempt++) {
        const code = newBookingCode();
        try {
          const [booking] = await tx.transaction(async (sp) =>
            sp.execute<{ id: string }>(sql`
              INSERT INTO bookings (code, tourist_id, property_id, check_in, check_out, guests_adults, status,
                                    hold_expires_at, subtotal_mnt, total_mnt, locale, special_requests, guest_contact)
              VALUES (${code}, ${input.touristId}, ${input.propertyId}, ${input.checkIn}, ${input.checkOut},
                      ${input.guests}, 'pending_payment', ${holdUntil.toISOString()}, ${lineTotal}, ${lineTotal},
                      ${input.locale}, ${input.specialRequests || null}, ${JSON.stringify(input.contact)}::jsonb)
              RETURNING id`),
          );
          await tx.execute(sql`
            INSERT INTO booking_items (booking_id, room_type_id, units, nightly_prices, line_total_mnt)
            VALUES (${booking!.id}, ${input.roomTypeId}, ${units}, ${JSON.stringify(nightlyPrices)}::jsonb, ${lineTotal})`);
          return { ok: true, bookingId: booking!.id, code } as const;
        } catch (e) {
          if (pgCode(e) !== "23505" || attempt >= 3) throw e; // code collision: draw again
        }
      }
    }),
  );
}

type Shift = "release" | "book" | "unbook" | "bookDirect";

/** Moves one booking's units between the counters for each of its nights. */
async function shiftUnits(tx: Tx, bookingId: string, shift: Shift) {
  const held = { release: -1, book: -1, unbook: 0, bookDirect: 0 }[shift];
  const booked = { release: 0, book: 1, unbook: -1, bookDirect: 1 }[shift];
  await tx.execute(sql`
    UPDATE inventory_days i
    SET units_held = i.units_held + x.units * ${held}::int,
        units_booked = i.units_booked + x.units * ${booked}::int
    FROM (SELECT room_type_id, sum(units)::int AS units FROM booking_items
          WHERE booking_id = ${bookingId} GROUP BY room_type_id) x,
         bookings b
    WHERE b.id = ${bookingId} AND i.room_type_id = x.room_type_id
      AND i.date >= b.check_in AND i.date < b.check_out`);
}

/** Expires unpaid bookings past their hold and frees their rooms. Safe to run concurrently. */
export async function releaseExpiredHolds(): Promise<number> {
  let total = 0;
  for (;;) {
    const n = await withRetry(() =>
      getDb().transaction(async (tx) => {
        const rows = await tx.execute<{ id: string }>(sql`
          SELECT id FROM bookings
          WHERE status = 'pending_payment' AND hold_expires_at < now()
          ORDER BY hold_expires_at
          LIMIT 50
          FOR UPDATE SKIP LOCKED`);
        for (const r of rows) {
          await shiftUnits(tx, r.id, "release");
          await tx.execute(sql`UPDATE bookings SET status = 'expired', updated_at = now() WHERE id = ${r.id}`);
        }
        return rows.length;
      }),
    );
    total += n;
    if (n < 50) return total;
  }
}

/** Confirmed stays whose check-out day has come are completed (reviews open in phase 7). */
/** Marks stays whose check-out day has come as completed; returns their ids (for review requests). */
export async function completeFinishedStays(now = new Date()): Promise<string[]> {
  const rows = await getDb().execute<{ id: string }>(sql`
    UPDATE bookings SET status = 'completed', updated_at = now()
    WHERE status = 'confirmed' AND check_out <= ${todayInMongolia(now)}
    RETURNING id`);
  return rows.map((r) => r.id);
}

// ── Payment confirmed ──────────────────────────────────────────────

export type ConfirmOutcome = "confirmed" | "alreadyConfirmed" | "unavailable" | "cancelled";

/**
 * Called inside the payment's transaction once the provider says it's paid.
 * A lapsed hold is re-acquired if the rooms are still free. Anything other
 * than "confirmed" means the caller must refund the payment.
 */
export async function confirmPaidBooking(tx: Tx, bookingId: string): Promise<ConfirmOutcome> {
  const [b] = await tx.execute<{ status: string }>(sql`SELECT status FROM bookings WHERE id = ${bookingId} FOR UPDATE`);
  if (!b) return "cancelled";
  if (b.status === "confirmed" || b.status === "completed") return "alreadyConfirmed";

  if (b.status === "pending_payment") {
    await shiftUnits(tx, bookingId, "book");
  } else if (b.status === "expired") {
    const ok = await tx
      .transaction(async (sp) => {
        await sp.execute(sql`
          INSERT INTO inventory_days (room_type_id, date, units_total)
          SELECT bi.room_type_id, d::date, r.total_units
          FROM booking_items bi
          JOIN room_types r ON r.id = bi.room_type_id
          JOIN bookings b ON b.id = bi.booking_id
          CROSS JOIN generate_series(b.check_in, b.check_out - 1, interval '1 day') AS d
          WHERE bi.booking_id = ${bookingId}
          ON CONFLICT DO NOTHING`);
        const [closed] = await sp.execute<{ any: boolean }>(sql`
          SELECT coalesce(bool_or(i.is_closed), false) AS any
          FROM booking_items bi JOIN bookings b ON b.id = bi.booking_id
          JOIN inventory_days i ON i.room_type_id = bi.room_type_id AND i.date >= b.check_in AND i.date < b.check_out
          WHERE bi.booking_id = ${bookingId}`);
        if (closed?.any) return false;
        await shiftUnits(sp, bookingId, "bookDirect"); // the CHECK constraint rejects it if sold out
        return true;
      })
      .catch((e) => {
        if (pgCode(e) === "23514") return false;
        throw e;
      });
    if (!ok) return "unavailable";
  } else {
    return "cancelled";
  }

  await tx.execute(sql`
    UPDATE bookings SET status = 'confirmed', hold_expires_at = NULL, updated_at = now() WHERE id = ${bookingId}`);
  return "confirmed";
}

/** Marks a paid booking that couldn't be confirmed as cancelled (the payment is refunded in full). */
export async function cancelUnavailable(tx: Tx, bookingId: string) {
  await tx.execute(sql`
    UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancellation_reason = 'unavailable', updated_at = now()
    WHERE id = ${bookingId} AND status IN ('expired', 'pending_payment')`);
}

// ── Cancellation ───────────────────────────────────────────────────

export type CancelBy = "guest" | "host";
export type CancelResult =
  | { ok: true; refundMnt: number; refundId: string | null; wasConfirmed: boolean }
  | { ok: false; error: "notFound" | "notCancellable" | "tooLate" };

/**
 * Cancels a booking. Unpaid holds are released. Paid bookings are refunded by
 * the property's policy when the guest cancels, in full when the host does,
 * and a pending refund row is created for the payment service to execute.
 */
export async function cancelBooking(bookingId: string, by: CancelBy, now = new Date()): Promise<CancelResult> {
  return withRetry(() =>
    getDb().transaction(async (tx) => {
      const [b] = await tx.execute<{
        status: string;
        checkIn: string;
        checkInTime: string;
        policy: CancellationPolicy;
        totalMnt: number;
      }>(sql`
        SELECT b.status, b.check_in::text AS "checkIn", p.check_in_time::text AS "checkInTime",
               p.cancellation_policy AS policy, b.total_mnt AS "totalMnt"
        FROM bookings b JOIN properties p ON p.id = b.property_id
        WHERE b.id = ${bookingId}
        FOR UPDATE OF b`);
      if (!b) return { ok: false, error: "notFound" } as const;

      if (b.status === "pending_payment") {
        await shiftUnits(tx, bookingId, "release");
        await tx.execute(sql`
          UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancellation_reason = ${by},
                 hold_expires_at = NULL, updated_at = now()
          WHERE id = ${bookingId}`);
        return { ok: true, refundMnt: 0, refundId: null, wasConfirmed: false } as const;
      }
      if (b.status !== "confirmed") return { ok: false, error: "notCancellable" } as const;

      const quote = refundQuote(b.policy, b.totalMnt, b.checkIn, b.checkInTime, now);
      if (!quote.cancellable) return { ok: false, error: "tooLate" } as const;
      const refundMnt = by === "host" ? b.totalMnt : quote.amountMnt;

      await shiftUnits(tx, bookingId, "unbook");
      await tx.execute(sql`
        UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancellation_reason = ${by}, updated_at = now()
        WHERE id = ${bookingId}`);

      let refundId: string | null = null;
      if (refundMnt > 0) {
        const [payment] = await tx.execute<{ id: string }>(sql`
          SELECT id FROM payments WHERE booking_id = ${bookingId} AND status = 'succeeded'
          ORDER BY paid_at DESC LIMIT 1`);
        if (payment) {
          const [refund] = await tx.execute<{ id: string }>(sql`
            INSERT INTO refunds (payment_id, amount, reason, status)
            VALUES (${payment.id}, ${refundMnt}, ${`cancelled_by_${by}`}, 'pending')
            RETURNING id`);
          refundId = refund!.id;
        }
      }
      return { ok: true, refundMnt, refundId, wasConfirmed: true } as const;
    }),
  );
}
