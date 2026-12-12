import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";

/**
 * Performance figures for the host and admin dashboards.
 *
 * Revenue is attributed to the check-in month. A booking earns its total when
 * it is confirmed, completed or a no-show; a cancelled booking keeps what was
 * paid minus refunds (pending refunds count as gone). Unpaid holds earn nothing.
 * Occupancy = room-nights sold / room-nights on sale (published listings, active
 * room types, in season and not closed).
 */

/** Today in Mongolia, in SQL. */
const mnToday = sql`(now() AT TIME ZONE 'Asia/Ulaanbaatar')::date`;

/** Revenue each booking row `b` contributes, in MNT. */
const revenueOf = sql`(CASE
    WHEN b.status IN ('confirmed', 'completed', 'no_show') THEN b.total_mnt
    WHEN b.status = 'cancelled' THEN greatest(0, coalesce(paid.amount, 0) - coalesce(paid.refunded, 0))
    ELSE 0 END)`;

/** Joins `paid` (amount paid and refunded) for booking `b`. */
const paidJoin = sql`
  LEFT JOIN LATERAL (
    SELECT sum(pm.amount) FILTER (WHERE pm.paid_at IS NOT NULL) AS amount,
           (SELECT coalesce(sum(rf.amount), 0) FROM refunds rf
              JOIN payments px ON px.id = rf.payment_id
             WHERE px.booking_id = b.id AND rf.status IN ('pending', 'succeeded')) AS refunded
    FROM payments pm WHERE pm.booking_id = b.id) paid ON true`;

const sold = sql`b.status IN ('confirmed', 'completed', 'no_show')`;

export type MonthRevenue = { month: string; revenueMnt: number; roomNights: number };

/** 12 months ending with the current one; months with no bookings are 0. */
async function revenueByMonth(scope: SQL): Promise<MonthRevenue[]> {
  const rows = await getDb().execute<MonthRevenue>(sql`
    WITH months AS (
      SELECT to_char(m, 'YYYY-MM') AS month
      FROM generate_series(date_trunc('month', ${mnToday}) - interval '11 months', date_trunc('month', ${mnToday}), interval '1 month') m
    ), agg AS (
      SELECT to_char(b.check_in, 'YYYY-MM') AS month,
             sum(${revenueOf})::float8 AS revenue,
             sum(CASE WHEN ${sold} THEN (b.check_out - b.check_in) * coalesce(bi.units, 1) ELSE 0 END)::int AS nights
      FROM bookings b
      JOIN properties p ON p.id = b.property_id
      LEFT JOIN LATERAL (SELECT sum(units)::int AS units FROM booking_items WHERE booking_id = b.id) bi ON true
      ${paidJoin}
      WHERE ${scope} AND b.check_in >= date_trunc('month', ${mnToday}) - interval '11 months'
        AND b.check_in < date_trunc('month', ${mnToday}) + interval '1 month'
      GROUP BY 1
    )
    SELECT months.month, coalesce(agg.revenue, 0)::float8 AS "revenueMnt", coalesce(agg.nights, 0)::int AS "roomNights"
    FROM months LEFT JOIN agg USING (month)
    ORDER BY months.month`);
  return [...rows];
}

/** Share of room-nights sold between from (inclusive) and to (exclusive), or null if nothing was on sale. */
async function occupancy(scope: SQL, from: SQL, to: SQL): Promise<number | null> {
  const [row] = await getDb().execute<{ onSale: number; sold: number }>(sql`
    WITH nights AS (SELECT d::date AS d FROM generate_series(${from}, ${to} - 1, interval '1 day') d),
    on_sale AS (
      SELECT coalesce(sum(coalesce(i.units_total, rt.total_units)), 0)::int AS n
      FROM properties p
      JOIN room_types rt ON rt.property_id = p.id AND rt.is_active
      CROSS JOIN nights
      LEFT JOIN inventory_days i ON i.room_type_id = rt.id AND i.date = nights.d
      WHERE ${scope} AND p.status = 'published'
        AND gerstay_in_season(nights.d, p.season_start_month, p.season_end_month)
        AND NOT coalesce(i.is_closed, false)
    ),
    sold_nights AS (
      SELECT coalesce(sum(bi.units * greatest(0, least(b.check_out, ${to}) - greatest(b.check_in, ${from}))), 0)::int AS n
      FROM bookings b
      JOIN properties p ON p.id = b.property_id
      JOIN booking_items bi ON bi.booking_id = b.id
      WHERE ${scope} AND ${sold} AND b.check_in < ${to} AND b.check_out > ${from}
    )
    SELECT on_sale.n AS "onSale", sold_nights.n AS sold FROM on_sale, sold_nights`);
  if (!row || row.onSale <= 0) return null;
  return Math.min(1, row.sold / row.onSale);
}

// ── Host ───────────────────────────────────────────────────────────

export type OwnerPerformance = {
  upcomingArrivals: number;
  revenue12mMnt: number;
  bookings12m: number;
  bookedAheadMnt: number;
  /** Average revenue per room-night sold over the last 12 months. */
  adrMnt: number | null;
  occupancyNext30: number | null;
  occupancyLast30: number | null;
  /** Paid bookings later cancelled, as a share of paid bookings made in the last 12 months. */
  cancellationRate: number | null;
  /** Published reviews with a host reply, as a share of all published reviews. */
  replyRate: number | null;
  unanswered: number;
  avgRating: number | null;
  months: MonthRevenue[];
};

export async function getOwnerPerformance(ownerId: string): Promise<OwnerPerformance> {
  const scope = sql`p.owner_id = ${ownerId}`;
  const db = getDb();
  const [[totals], [reviews], months, next30, last30] = await Promise.all([
    db.execute<Pick<OwnerPerformance, "upcomingArrivals" | "revenue12mMnt" | "bookings12m" | "bookedAheadMnt"> & {
      nights12m: number;
      paid12m: number;
      cancelledPaid12m: number;
    }>(sql`
      SELECT
        count(*) FILTER (WHERE b.status = 'confirmed' AND b.check_in BETWEEN ${mnToday} AND ${mnToday} + 30)::int AS "upcomingArrivals",
        coalesce(sum(${revenueOf}) FILTER (WHERE b.check_in > ${mnToday} - 365 AND b.check_in <= ${mnToday}), 0)::float8 AS "revenue12mMnt",
        count(*) FILTER (WHERE ${sold} AND b.check_in > ${mnToday} - 365 AND b.check_in <= ${mnToday})::int AS "bookings12m",
        coalesce(sum(b.total_mnt) FILTER (WHERE b.status = 'confirmed' AND b.check_in > ${mnToday}), 0)::float8 AS "bookedAheadMnt",
        coalesce(sum((b.check_out - b.check_in) * coalesce(bi.units, 1))
                 FILTER (WHERE ${sold} AND b.check_in > ${mnToday} - 365 AND b.check_in <= ${mnToday}), 0)::int AS "nights12m",
        count(*) FILTER (WHERE b.created_at > now() - interval '365 days'
                         AND (${sold} OR (b.status = 'cancelled' AND paid.amount > 0)))::int AS "paid12m",
        count(*) FILTER (WHERE b.created_at > now() - interval '365 days'
                         AND b.status = 'cancelled' AND paid.amount > 0)::int AS "cancelledPaid12m"
      FROM bookings b
      JOIN properties p ON p.id = b.property_id
      LEFT JOIN LATERAL (SELECT sum(units)::int AS units FROM booking_items WHERE booking_id = b.id) bi ON true
      ${paidJoin}
      WHERE ${scope}`),
    db.execute<{ published: number; replied: number; avgRating: number | null }>(sql`
      SELECT count(*) FILTER (WHERE r.status = 'published')::int AS published,
             count(*) FILTER (WHERE r.status = 'published' AND r.owner_reply IS NOT NULL)::int AS replied,
             (avg(r.rating) FILTER (WHERE r.status = 'published'))::float8 AS "avgRating"
      FROM reviews r JOIN properties p ON p.id = r.property_id
      WHERE ${scope}`),
    revenueByMonth(scope),
    occupancy(scope, mnToday, sql`${mnToday} + 30`),
    occupancy(scope, sql`${mnToday} - 30`, mnToday),
  ]);
  const t = totals ?? { upcomingArrivals: 0, revenue12mMnt: 0, bookings12m: 0, bookedAheadMnt: 0, nights12m: 0, paid12m: 0, cancelledPaid12m: 0 };
  const r = reviews ?? { published: 0, replied: 0, avgRating: null };
  return {
    upcomingArrivals: t.upcomingArrivals,
    revenue12mMnt: t.revenue12mMnt,
    bookings12m: t.bookings12m,
    bookedAheadMnt: t.bookedAheadMnt,
    adrMnt: t.nights12m > 0 ? Math.round(t.revenue12mMnt / t.nights12m) : null,
    occupancyNext30: next30,
    occupancyLast30: last30,
    cancellationRate: t.paid12m > 0 ? t.cancelledPaid12m / t.paid12m : null,
    replyRate: r.published > 0 ? r.replied / r.published : null,
    unanswered: r.published - r.replied,
    avgRating: r.avgRating,
    months,
  };
}

// ── Platform ───────────────────────────────────────────────────────

export type PlatformKpis = {
  gmv30dMnt: number;
  bookings30d: number;
  refunds30dMnt: number;
  manualRefunds: number;
  occupancyNext30: number | null;
  reviewQueue: number;
  avgRating: number | null;
  months: MonthRevenue[];
};

export async function getPlatformKpis(): Promise<PlatformKpis> {
  const db = getDb();
  const all = sql`true`;
  const [[money], [rev], months, next30] = await Promise.all([
    db.execute<{ gmv: number; bookings: number }>(sql`
      SELECT coalesce(sum(pm.amount), 0)::float8 AS gmv, count(DISTINCT pm.booking_id)::int AS bookings
      FROM payments pm WHERE pm.paid_at > now() - interval '30 days'`),
    db.execute<{ refunds: number; manual: number; queue: number; avgRating: number | null }>(sql`
      SELECT (SELECT coalesce(sum(amount), 0)::float8 FROM refunds
               WHERE status IN ('pending', 'succeeded') AND created_at > now() - interval '30 days') AS refunds,
             (SELECT count(*)::int FROM refunds WHERE status = 'pending' AND provider_ref IS NULL
               AND created_at < now() - interval '1 hour') AS manual,
             (SELECT count(*)::int FROM reviews WHERE status = 'pending' OR reported_at IS NOT NULL) AS queue,
             (SELECT avg(rating)::float8 FROM reviews WHERE status = 'published') AS "avgRating"`),
    revenueByMonth(all),
    occupancy(all, mnToday, sql`${mnToday} + 30`),
  ]);
  return {
    gmv30dMnt: money?.gmv ?? 0,
    bookings30d: money?.bookings ?? 0,
    refunds30dMnt: rev?.refunds ?? 0,
    manualRefunds: rev?.manual ?? 0,
    occupancyNext30: next30,
    reviewQueue: rev?.queue ?? 0,
    avgRating: rev?.avgRating ?? null,
    months,
  };
}
