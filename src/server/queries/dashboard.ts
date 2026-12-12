import "server-only";
import { sql } from "drizzle-orm";
import type { Locale } from "@/i18n/routing";
import { getDb } from "@/server/db";
import { propertyText } from "@/server/db/sql";
import type { StayCard } from "./stays";

// Every function takes the *verified* user id from requireRole(); never pass
// ids that come from the client.

export type BookingStatus =
  | "pending_payment"
  | "confirmed"
  | "cancelled"
  | "expired"
  | "completed"
  | "no_show";

export type Trip = {
  id: string;
  code: string;
  checkIn: string;
  checkOut: string;
  status: BookingStatus;
  totalMnt: number;
  guests: number;
  slug: string;
  type: StayCard["type"];
  name: string;
  aimag: string | null;
  reviewed: boolean;
  upcoming: boolean;
};

/** Holds that lapsed, or were cancelled before any payment, are noise: hidden from lists. */
const everPaid = sql`EXISTS (SELECT 1 FROM payments py WHERE py.booking_id = b.id AND py.paid_at IS NOT NULL)`;
const visibleToGuest = sql`(b.status NOT IN ('expired', 'cancelled') OR (b.status = 'cancelled' AND ${everPaid}))`;
/** Hosts see bookings once paid. */
export const visibleToHost = sql`(b.status IN ('confirmed', 'completed', 'no_show') OR (b.status = 'cancelled' AND ${everPaid}))`;

export async function getTouristTrips(userId: string, locale: Locale): Promise<Trip[]> {
  const rows = await getDb().execute<Trip>(sql`
    SELECT b.id, b.code, b.status,
           b.check_in::text  AS "checkIn",
           b.check_out::text AS "checkOut",
           b.total_mnt       AS "totalMnt",
           b.guests_adults + b.guests_children AS guests,
           p.slug, p.type, p.aimag,
           t.name AS name,
           EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id) AS reviewed,
           (b.check_out >= current_date AND b.status IN ('confirmed', 'pending_payment')) AS upcoming
    FROM bookings b
    JOIN properties p ON p.id = b.property_id
    ${propertyText(locale)}
    WHERE b.tourist_id = ${userId} AND ${visibleToGuest}
    ORDER BY b.check_in DESC
    LIMIT 100`);
  return [...rows];
}

export async function getFavoriteStays(userId: string, locale: Locale): Promise<StayCard[]> {
  const rows = await getDb().execute<StayCard>(sql`
    SELECT p.id, p.slug, p.type, p.aimag,
           p.avg_rating::float8 AS "avgRating", p.review_count AS "reviewCount",
           t.name AS name,
           t.short_description AS "shortDescription",
           (SELECT min(r.base_price_mnt) FROM room_types r WHERE r.property_id = p.id AND r.is_active) AS "minPriceMnt",
           (SELECT i.url FROM property_images i WHERE i.property_id = p.id
             ORDER BY i.is_cover DESC, i.sort_order LIMIT 1) AS "coverUrl"
    FROM favorites f
    JOIN properties p ON p.id = f.property_id AND p.status = 'published'
    ${propertyText(locale)}
    WHERE f.user_id = ${userId}
    ORDER BY f.created_at DESC`);
  return [...rows];
}

export async function getTouristStats(userId: string) {
  const [row] = await getDb().execute<{ reviews: number; favorites: number }>(sql`
    SELECT (SELECT count(*) FROM reviews WHERE tourist_id = ${userId})::int AS reviews,
           (SELECT count(*) FROM favorites WHERE user_id = ${userId})::int AS favorites`);
  return row ?? { reviews: 0, favorites: 0 };
}

// ── Owner ────────────────────────────────────────────────────────────

export type OwnerProfile = {
  businessName: string;
  verificationStatus: "pending" | "verified" | "rejected";
};

export async function getOwnerProfile(userId: string): Promise<OwnerProfile | null> {
  const [row] = await getDb().execute<OwnerProfile>(sql`
    SELECT business_name AS "businessName", verification_status AS "verificationStatus"
    FROM owner_profiles WHERE user_id = ${userId}`);
  return row ?? null;
}

export type OwnerListing = {
  id: string;
  slug: string;
  name: string;
  type: StayCard["type"];
  status: "draft" | "pending_review" | "published" | "suspended";
  aimag: string | null;
  avgRating: number | null;
  reviewCount: number;
  roomTypes: number;
  units: number;
};

export async function getOwnerListings(userId: string, locale: Locale): Promise<OwnerListing[]> {
  const rows = await getDb().execute<OwnerListing>(sql`
    SELECT p.id, p.slug, p.type, p.status, p.aimag,
           p.avg_rating::float8 AS "avgRating", p.review_count AS "reviewCount",
           t.name AS name,
           count(rt.id)::int AS "roomTypes",
           coalesce(sum(rt.total_units), 0)::int AS units
    FROM properties p
    ${propertyText(locale)}
    LEFT JOIN room_types rt ON rt.property_id = p.id AND rt.is_active
    WHERE p.owner_id = ${userId}
    GROUP BY p.id, t.name
    ORDER BY p.created_at`);
  return [...rows];
}

export type OwnerKpis = {
  upcomingArrivals: number;
  revenue12mMnt: number;
  bookings12m: number;
  avgRating: number | null;
};

export async function getOwnerKpis(userId: string): Promise<OwnerKpis> {
  const [row] = await getDb().execute<OwnerKpis>(sql`
    SELECT
      count(*) FILTER (WHERE b.status = 'confirmed'
                       AND b.check_in BETWEEN current_date AND current_date + 30)::int AS "upcomingArrivals",
      coalesce(sum(b.total_mnt) FILTER (WHERE b.status IN ('confirmed', 'completed')
                       AND b.check_in >= current_date - 365), 0)::int8::float8 AS "revenue12mMnt",
      count(*) FILTER (WHERE b.status IN ('confirmed', 'completed')
                       AND b.check_in >= current_date - 365)::int AS "bookings12m",
      (SELECT (sum(p.avg_rating * p.review_count) / nullif(sum(p.review_count), 0))::float8
         FROM properties p WHERE p.owner_id = ${userId}) AS "avgRating"
    FROM bookings b
    JOIN properties p ON p.id = b.property_id
    WHERE p.owner_id = ${userId}`);
  return row ?? { upcomingArrivals: 0, revenue12mMnt: 0, bookings12m: 0, avgRating: null };
}

export type OwnerBooking = {
  id: string;
  code: string;
  guestName: string;
  propertyName: string;
  checkIn: string;
  checkOut: string;
  status: BookingStatus;
  totalMnt: number;
};

export async function getOwnerRecentBookings(userId: string, locale: Locale, limit = 6): Promise<OwnerBooking[]> {
  const rows = await getDb().execute<OwnerBooking>(sql`
    SELECT b.id, b.code, b.status, b.total_mnt AS "totalMnt",
           b.check_in::text AS "checkIn", b.check_out::text AS "checkOut",
           u.name AS "guestName",
           t.name AS "propertyName"
    FROM bookings b
    JOIN properties p ON p.id = b.property_id
    JOIN users u ON u.id = b.tourist_id
    ${propertyText(locale)}
    WHERE p.owner_id = ${userId} AND ${visibleToHost}
    ORDER BY b.check_in DESC
    LIMIT ${limit}`);
  return [...rows];
}

// ── Admin ────────────────────────────────────────────────────────────

export async function getAdminOverview() {
  const db = getDb();
  const [counts] = await db.execute<{
    tourists: number;
    owners: number;
    published: number;
    pendingListings: number;
    pendingHosts: number;
    bookings: number;
  }>(sql`
    SELECT (SELECT count(*) FROM users WHERE role = 'tourist')::int AS tourists,
           (SELECT count(*) FROM users WHERE role = 'owner')::int AS owners,
           (SELECT count(*) FROM properties WHERE status = 'published')::int AS published,
           (SELECT count(*) FROM properties WHERE status = 'pending_review')::int AS "pendingListings",
           (SELECT count(*) FROM owner_profiles WHERE verification_status = 'pending')::int AS "pendingHosts",
           (SELECT count(*) FROM bookings)::int AS bookings`);
  const pendingHosts = await db.execute<{
    userId: string;
    name: string;
    email: string;
    businessName: string;
    createdAt: string;
  }>(sql`
    SELECT o.user_id AS "userId", u.name, u.email, o.business_name AS "businessName",
           o.created_at::text AS "createdAt"
    FROM owner_profiles o JOIN users u ON u.id = o.user_id
    WHERE o.verification_status = 'pending'
    ORDER BY o.created_at DESC
    LIMIT 20`);
  return { counts: counts!, pendingHosts: [...pendingHosts] };
}

// ── Owner bookings page ──────────────────────────────────────────────

export const ownerBookingTabs = ["upcoming", "past", "cancelled"] as const;
export type OwnerBookingTab = (typeof ownerBookingTabs)[number];

export type OwnerBookingRow = OwnerBooking & { roomName: string; units: number; guests: number };

/** A host's paid bookings across all their listings, by tab. */
export async function getOwnerBookings(userId: string, locale: Locale, tab: OwnerBookingTab): Promise<OwnerBookingRow[]> {
  const today = sql`(now() AT TIME ZONE 'Asia/Ulaanbaatar')::date`;
  const filter = {
    upcoming: sql`b.status = 'confirmed' AND b.check_out > ${today}`,
    past: sql`(b.status IN ('completed', 'no_show') OR (b.status = 'confirmed' AND b.check_out <= ${today}))`,
    cancelled: sql`b.status = 'cancelled' AND ${visibleToHost}`,
  }[tab];
  const order = { upcoming: sql`b.check_in ASC`, past: sql`b.check_in DESC`, cancelled: sql`b.cancelled_at DESC` }[tab];
  const rows = await getDb().execute<OwnerBookingRow>(sql`
    SELECT b.id, b.code, b.status, b.total_mnt AS "totalMnt",
           b.check_in::text AS "checkIn", b.check_out::text AS "checkOut",
           (b.guests_adults + b.guests_children)::int AS guests,
           coalesce(nullif(b.guest_contact->>'name', ''), u.name) AS "guestName",
           t.name AS "propertyName",
           coalesce((SELECT x.name FROM room_type_translations x WHERE x.room_type_id = bi.room_type_id
                     ORDER BY (x.locale = ${locale}) DESC, (x.locale = 'en') DESC LIMIT 1), '') AS "roomName",
           coalesce(bi.units, 1)::int AS units
    FROM bookings b
    JOIN properties p ON p.id = b.property_id
    JOIN users u ON u.id = b.tourist_id
    LEFT JOIN LATERAL (SELECT room_type_id, units FROM booking_items WHERE booking_id = b.id LIMIT 1) bi ON true
    ${propertyText(locale)}
    WHERE p.owner_id = ${userId} AND ${filter}
    ORDER BY ${order}
    LIMIT 200`);
  return [...rows];
}
