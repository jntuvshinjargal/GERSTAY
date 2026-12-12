/**
 * Booking-core test against a real database: concurrent holds can't oversell,
 * holds expire, late payments re-acquire or fail cleanly, cancellations free
 * rooms, and inventory counters always match the bookings. Also checks the
 * refund policy maths.
 *
 *   npm run db:seed && npm run test:holds
 *
 * Runs with the react-server condition so server-only modules load outside
 * Next. Cleans up everything it creates.
 */
import assert from "node:assert/strict";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { refundQuote } from "@/lib/booking/policy";
import {
  cancelBooking,
  confirmPaidBooking,
  createHold,
  releaseExpiredHolds,
  type HoldInput,
} from "@/server/booking/core";
import { getDb } from "@/server/db";

config({ path: [".env.local", ".env"], quiet: true });

const results: string[] = [];
async function check(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    results.push(`PASS  ${name}`);
  } catch (e) {
    results.push(`FAIL  ${name}  — ${e instanceof Error ? e.message : String(e)}`);
  }
}

const db = () => getDb();

// A future, in-season stretch far from seeded bookings.
const year = new Date().getUTCFullYear() + 1;
const CHECK_IN = `${year}-07-20`;
const CHECK_OUT = `${year}-07-23`; // 3 nights
const STOCK = 2;

async function main() {
  // ── Policy maths (pure) ──────────────────────────────────────────
  const at = (iso: string) => new Date(iso);
  await check("flexible: full refund until 24 h before arrival", () => {
    const q = refundQuote("flexible", 300_000, "2027-07-20", "14:00", at("2027-07-19T05:59:00Z")); // 13:59 UB time
    assert.equal(q.percent, 100);
    assert.equal(q.amountMnt, 300_000);
    assert.equal(q.deadline, "2027-07-19T06:00:00.000Z");
  });
  await check("flexible: nothing back inside 24 h", () => {
    const q = refundQuote("flexible", 300_000, "2027-07-20", "14:00", at("2027-07-19T06:01:00Z"));
    assert.equal(q.percent, 0);
    assert.equal(q.cancellable, true);
  });
  await check("moderate: 5 days", () => {
    assert.equal(refundQuote("moderate", 100_001, "2027-07-20", "14:00", at("2027-07-15T05:00:00Z")).amountMnt, 100_001);
    assert.equal(refundQuote("moderate", 100_001, "2027-07-20", "14:00", at("2027-07-15T07:00:00Z")).amountMnt, 0);
  });
  await check("strict: 50% until 14 days, rounded down", () => {
    assert.equal(refundQuote("strict", 100_001, "2027-07-20", "14:00", at("2027-07-01T00:00:00Z")).amountMnt, 50_000);
    assert.equal(refundQuote("strict", 100_001, "2027-07-20", "14:00", at("2027-07-10T00:00:00Z")).percent, 0);
  });
  await check("no cancelling after arrival", () => {
    assert.equal(refundQuote("flexible", 1, "2027-07-20", "14:00", at("2027-07-20T06:00:00Z")).cancellable, false);
  });

  // ── Fixture: one room, STOCK units, temporary travellers ─────────
  const [room] = await db().execute<{ roomId: string; propertyId: string; maxGuests: number; minNights: number }>(sql`
    SELECT r.id AS "roomId", p.id AS "propertyId", r.max_guests AS "maxGuests", r.min_nights AS "minNights"
    FROM room_types r JOIN properties p ON p.id = r.property_id
    WHERE p.status = 'published' AND r.is_active AND r.min_nights <= 3
      AND gerstay_in_season(${CHECK_IN}::date, p.season_start_month, p.season_end_month)
      AND gerstay_in_season(${CHECK_OUT}::date - 1, p.season_start_month, p.season_end_month)
    ORDER BY r.id LIMIT 1`);
  assert.ok(room, "no published in-season room found (did you seed?)");

  const original = await db().execute(sql`
    SELECT room_type_id, date::text AS date, units_total, units_held, units_booked, price_mnt, is_closed
    FROM inventory_days WHERE room_type_id = ${room.roomId} AND date >= ${CHECK_IN} AND date < ${CHECK_OUT}`);
  await db().execute(sql`
    INSERT INTO inventory_days (room_type_id, date, units_total)
    SELECT ${room.roomId}::uuid, d::date, ${STOCK} FROM generate_series(${CHECK_IN}::date, ${CHECK_OUT}::date - 1, interval '1 day') d
    ON CONFLICT (room_type_id, date) DO UPDATE SET units_total = ${STOCK}, units_held = 0, units_booked = 0, is_closed = false, price_mnt = NULL`);

  const users = await db().execute<{ id: string }>(sql`
    INSERT INTO users (email, name, role)
    SELECT 'holds-test-' || g || '@example.test', 'Holds Test ' || g, 'tourist' FROM generate_series(1, 12) g
    RETURNING id`);
  const ids = users.map((u) => u.id);
  const pgArray = sql`${`{${ids.join(",")}}`}::uuid[]`;
  const input = (touristId: string): HoldInput => ({
    touristId,
    propertyId: room.propertyId,
    roomTypeId: room.roomId,
    checkIn: CHECK_IN,
    checkOut: CHECK_OUT,
    guests: 1,
    contact: { name: "Holds Test", email: "holds@example.test" },
    locale: "en",
  });
  const counters = async () => {
    const rows = await db().execute<{ held: number; booked: number }>(sql`
      SELECT min(units_held)::int AS held, min(units_booked)::int AS booked, max(units_held)::int AS "maxHeld"
      FROM inventory_days WHERE room_type_id = ${room.roomId} AND date >= ${CHECK_IN} AND date < ${CHECK_OUT}`);
    return rows[0]!;
  };
  const status = async (id: string) =>
    (await db().execute<{ status: string }>(sql`SELECT status FROM bookings WHERE id = ${id}`))[0]?.status;
  const confirm = (id: string) => db().transaction((tx) => confirmPaidBooking(tx, id));
  const lapse = (id: string) =>
    db().execute(sql`UPDATE bookings SET hold_expires_at = now() - interval '1 minute' WHERE id = ${id}`);

  try {
    // ── Concurrency: 10 travellers race for 2 units ────────────────
    const raced = await Promise.all(ids.slice(0, 10).map((u) => createHold(input(u))));
    const won = raced.filter((r) => r.ok) as Extract<(typeof raced)[number], { ok: true }>[];
    await check("10 concurrent holds for 2 units: exactly 2 win", () => {
      assert.equal(won.length, STOCK);
      assert.ok(raced.filter((r) => !r.ok).every((r) => !r.ok && r.error === "soldOut"));
    });
    await check("held counters match the winners on every night", async () => {
      const c = await counters();
      assert.equal(c.held, STOCK);
      assert.equal(c.booked, 0);
    });
    await check("price is recomputed server-side", async () => {
      const [b] = await db().execute<{ total: number; nights: number }>(sql`
        SELECT total_mnt AS total, jsonb_array_length(bi.nightly_prices) AS nights
        FROM bookings b JOIN booking_items bi ON bi.booking_id = b.id WHERE b.id = ${won[0]!.bookingId}`);
      assert.ok(b!.total > 0);
      assert.equal(b!.nights, 3);
    });
    await check("an 11th traveller is told it's sold out", async () => {
      const r = await createHold(input(ids[10]!));
      assert.deepEqual(r, { ok: false, error: "soldOut" });
    });

    const [a, b] = won.map((w) => w.bookingId) as [string, string];

    // ── Expiry ─────────────────────────────────────────────────────
    await lapse(a);
    const released = await releaseExpiredHolds();
    await check("a lapsed hold expires and frees its room", async () => {
      assert.ok(released >= 1);
      assert.equal(await status(a), "expired");
      assert.equal((await counters()).held, 1);
    });

    const c = await createHold(input(ids[10]!));
    await check("the freed room can be held again", () => assert.ok(c.ok));

    await check("a late payment can't take a room that was resold", async () => {
      assert.equal(await confirm(a), "unavailable");
      assert.equal(await status(a), "expired");
      const k = await counters();
      assert.equal(k.held, 2);
      assert.equal(k.booked, 0);
    });

    await check("paying a held booking confirms it (held → booked)", async () => {
      assert.equal(await confirm(b), "confirmed");
      assert.equal(await status(b), "confirmed");
      const k = await counters();
      assert.equal(k.held, 1);
      assert.equal(k.booked, 1);
    });
    await check("a second payment for the same booking is detected", async () => {
      assert.equal(await confirm(b), "alreadyConfirmed");
    });

    // ── Cancellation ───────────────────────────────────────────────
    await check("cancelling an unpaid hold frees the room", async () => {
      assert.ok(c.ok);
      const r = await cancelBooking(c.bookingId, "guest");
      assert.ok(r.ok && r.refundMnt === 0 && !r.wasConfirmed);
      assert.equal((await counters()).held, 0);
    });
    await check("a late payment re-acquires the room when it's free", async () => {
      assert.equal(await confirm(a), "confirmed");
      assert.equal((await counters()).booked, 2);
    });
    await check("a guest cancelling a confirmed stay frees it (policy refund)", async () => {
      const r = await cancelBooking(b, "guest", new Date(`${year}-06-01T00:00:00Z`));
      assert.ok(r.ok && r.wasConfirmed);
      assert.equal(await status(b), "cancelled");
      assert.equal((await counters()).booked, 1);
    });
    await check("a cancelled booking can't be cancelled twice", async () => {
      assert.deepEqual(await cancelBooking(b, "guest"), { ok: false, error: "notCancellable" });
    });
    await check("no cancelling after arrival", async () => {
      assert.deepEqual(await cancelBooking(a, "host", new Date(`${CHECK_IN}T07:00:00Z`)), { ok: false, error: "tooLate" });
    });

    // ── Race: payment confirmation vs. the expiry sweep ────────────
    const d = await createHold(input(ids[11]!));
    assert.ok(d.ok);
    await lapse(d.bookingId);
    const [, outcome] = await Promise.all([releaseExpiredHolds(), confirm(d.bookingId)]);
    await check("confirm racing the expiry sweep ends consistent", async () => {
      const s = await status(d.bookingId);
      assert.ok(outcome === "confirmed" ? s === "confirmed" : s === "expired", `${outcome} / ${s}`);
    });

    await check("counters equal the sum of active bookings on every night", async () => {
      const bad = await db().execute(sql`
        SELECT i.date FROM inventory_days i
        LEFT JOIN LATERAL (
          SELECT coalesce(sum(bi.units) FILTER (WHERE b.status = 'pending_payment'), 0) AS held,
                 coalesce(sum(bi.units) FILTER (WHERE b.status = 'confirmed'), 0) AS booked
          FROM bookings b JOIN booking_items bi ON bi.booking_id = b.id
          WHERE bi.room_type_id = i.room_type_id AND i.date >= b.check_in AND i.date < b.check_out
        ) x ON true
        WHERE i.room_type_id = ${room.roomId} AND i.date >= ${CHECK_IN} AND i.date < ${CHECK_OUT}
          AND (i.units_held <> x.held OR i.units_booked <> x.booked)`);
      assert.equal(bad.length, 0, `mismatch on ${bad.length} nights`);
    });

    await check("holds per traveller are capped", async () => {
      await db().execute(sql`UPDATE inventory_days SET units_total = 10
        WHERE room_type_id = ${room.roomId} AND date >= ${CHECK_IN} AND date < ${CHECK_OUT}`);
      const u = ids[0]!;
      const r = [];
      for (let i = 0; i < 4; i++) r.push(await createHold(input(u)));
      assert.equal(r.filter((x) => x.ok).length, 3); // MAX_OPEN_HOLDS
      assert.deepEqual(r.at(-1), { ok: false, error: "tooManyHolds" });
    });
  } finally {
    await db().execute(sql`
      DELETE FROM booking_items WHERE booking_id IN (SELECT id FROM bookings WHERE tourist_id = ANY(${pgArray}))`);
    await db().execute(sql`DELETE FROM bookings WHERE tourist_id = ANY(${pgArray})`);
    await db().execute(sql`DELETE FROM users WHERE id = ANY(${pgArray})`);
    await db().execute(sql`
      DELETE FROM inventory_days WHERE room_type_id = ${room.roomId} AND date >= ${CHECK_IN} AND date < ${CHECK_OUT}`);
    for (const row of original as unknown as Record<string, unknown>[]) {
      await db().execute(sql`
        INSERT INTO inventory_days (room_type_id, date, units_total, units_held, units_booked, price_mnt, is_closed)
        VALUES (${row.room_type_id as string}, ${row.date as string}, ${row.units_total as number}, ${row.units_held as number},
                ${row.units_booked as number}, ${row.price_mnt as number | null}, ${row.is_closed as boolean})`);
    }
  }

  console.log(results.join("\n"));
  const failed = results.filter((r) => r.startsWith("FAIL")).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  await (getDb() as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
