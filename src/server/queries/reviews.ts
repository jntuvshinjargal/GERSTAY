import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Locale } from "@/i18n/routing";
import { REVIEW_WINDOW_DAYS, type ReportReason, type ReviewStatus } from "@/lib/reviews/rules";
import { getDb } from "@/server/db";

/** A review with everything the guest, host and admin views need. Timestamps are ISO strings. */
export type ReviewRow = {
  id: string;
  bookingId: string;
  code: string;
  propertyId: string;
  propertyName: string;
  slug: string;
  rating: number;
  cleanliness: number | null;
  location: number | null;
  value: number | null;
  hospitality: number | null;
  body: string | null;
  locale: Locale;
  status: ReviewStatus;
  ownerReply: string | null;
  ownerRepliedAt: string | null;
  moderationNote: string | null;
  reportReason: ReportReason | null;
  reportNote: string | null;
  reportedAt: string | null;
  reportedByHost: boolean;
  createdAt: string;
  /** "First L." as shown publicly. */
  author: string;
  guestName: string;
  ownerName: string;
  checkIn: string;
  checkOut: string;
};

const publicName = (col: SQL) =>
  sql`trim(split_part(${col}, ' ', 1) || ' ' || coalesce(nullif(left(split_part(${col}, ' ', 2), 1), '') || '.', ''))`;

function reviewQuery(locale: Locale, where: SQL, tail: SQL = sql``) {
  return sql`
    SELECT r.id, r.booking_id AS "bookingId", b.code, r.property_id AS "propertyId", pt.name AS "propertyName", p.slug,
           r.rating, r.cleanliness, r.location, r.value, r.hospitality, r.body, r.locale, r.status,
           r.owner_reply AS "ownerReply", to_json(r.owner_replied_at)#>>'{}' AS "ownerRepliedAt",
           r.moderation_note AS "moderationNote", r.report_reason AS "reportReason", r.report_note AS "reportNote",
           to_json(r.reported_at)#>>'{}' AS "reportedAt", (r.reported_by IS NOT NULL) AS "reportedByHost",
           to_json(r.created_at)#>>'{}' AS "createdAt",
           ${publicName(sql`tu.name`)} AS author, tu.name AS "guestName", ou.name AS "ownerName",
           b.check_in::text AS "checkIn", b.check_out::text AS "checkOut"
    FROM reviews r
    JOIN bookings b ON b.id = r.booking_id
    JOIN properties p ON p.id = r.property_id
    JOIN users tu ON tu.id = r.tourist_id
    JOIN users ou ON ou.id = p.owner_id
    JOIN LATERAL (SELECT x.name FROM property_translations x WHERE x.property_id = p.id
                  ORDER BY (x.locale = ${locale}) DESC, (x.locale = 'en') DESC, x.locale LIMIT 1) pt ON true
    WHERE ${where}
    ${tail}`;
}

export async function getReviewForBooking(bookingId: string, locale: Locale): Promise<ReviewRow | null> {
  if (!z.uuid().safeParse(bookingId).success) return null;
  const [row] = await getDb().execute<ReviewRow>(reviewQuery(locale, sql`r.booking_id = ${bookingId}`));
  return row ?? null;
}

export async function getReviewById(reviewId: string, locale: Locale): Promise<ReviewRow | null> {
  if (!z.uuid().safeParse(reviewId).success) return null;
  const [row] = await getDb().execute<ReviewRow>(reviewQuery(locale, sql`r.id = ${reviewId}`));
  return row ?? null;
}

// ── Guest ──────────────────────────────────────────────────────────

export type StayToReview = {
  bookingId: string;
  code: string;
  propertyName: string;
  slug: string;
  coverUrl: string | null;
  checkIn: string;
  checkOut: string;
  /** Last day to review (Mongolian date). */
  deadline: string;
};

/** Finished stays this guest can still review, soonest deadline first. */
export async function getStaysToReview(touristId: string, locale: Locale, today: string): Promise<StayToReview[]> {
  const rows = await getDb().execute<StayToReview>(sql`
    SELECT b.id AS "bookingId", b.code, pt.name AS "propertyName", p.slug,
           (SELECT i.url FROM property_images i WHERE i.property_id = p.id
            ORDER BY i.is_cover DESC, i.sort_order LIMIT 1) AS "coverUrl",
           b.check_in::text AS "checkIn", b.check_out::text AS "checkOut",
           (b.check_out + ${REVIEW_WINDOW_DAYS}::int)::text AS deadline
    FROM bookings b
    JOIN properties p ON p.id = b.property_id
    JOIN LATERAL (SELECT x.name FROM property_translations x WHERE x.property_id = p.id
                  ORDER BY (x.locale = ${locale}) DESC, (x.locale = 'en') DESC, x.locale LIMIT 1) pt ON true
    WHERE b.tourist_id = ${touristId}
      AND b.status IN ('completed', 'confirmed')
      AND b.check_out <= ${today}::date
      AND b.check_out + ${REVIEW_WINDOW_DAYS}::int >= ${today}::date
      AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id)
    ORDER BY b.check_out`);
  return [...rows];
}

export async function getTouristReviews(touristId: string, locale: Locale): Promise<ReviewRow[]> {
  const rows = await getDb().execute<ReviewRow>(reviewQuery(locale, sql`r.tourist_id = ${touristId}`, sql`ORDER BY r.created_at DESC`));
  return [...rows];
}

// ── Host ───────────────────────────────────────────────────────────

export const ownerReviewFilters = ["unanswered", "all", "reported"] as const;
export type OwnerReviewFilter = (typeof ownerReviewFilters)[number];

const ownerFilterSql: Record<OwnerReviewFilter, SQL> = {
  unanswered: sql`r.status = 'published' AND r.owner_reply IS NULL`,
  all: sql`true`,
  reported: sql`r.reported_by IS NOT NULL`,
};

/** Reviews of the host's listings. Pending (held) reviews stay out until a moderator approves them. */
export async function getOwnerReviews(
  ownerId: string,
  locale: Locale,
  filter: OwnerReviewFilter,
): Promise<{ items: ReviewRow[]; counts: Record<OwnerReviewFilter, number> }> {
  const db = getDb();
  const mine = sql`p.owner_id = ${ownerId} AND r.status <> 'pending'`;
  const [items, [counts]] = await Promise.all([
    db.execute<ReviewRow>(reviewQuery(locale, sql`${mine} AND ${ownerFilterSql[filter]}`, sql`ORDER BY r.created_at DESC LIMIT 100`)),
    db.execute<Record<OwnerReviewFilter, number>>(sql`
      SELECT count(*) FILTER (WHERE ${ownerFilterSql.unanswered})::int AS unanswered,
             count(*)::int AS all,
             count(*) FILTER (WHERE ${ownerFilterSql.reported})::int AS reported
      FROM reviews r JOIN properties p ON p.id = r.property_id
      WHERE ${mine}`),
  ]);
  return { items: [...items], counts: counts ?? { unanswered: 0, all: 0, reported: 0 } };
}

// ── Admin ──────────────────────────────────────────────────────────

export const adminReviewFilters = ["queue", "hidden", "all"] as const;
export type AdminReviewFilter = (typeof adminReviewFilters)[number];
export const ADMIN_PAGE_SIZE = 25;

const adminFilterSql: Record<AdminReviewFilter, SQL> = {
  queue: sql`(r.status = 'pending' OR r.reported_at IS NOT NULL)`,
  hidden: sql`r.status = 'hidden'`,
  all: sql`true`,
};

/** The moderation queue (held and reported reviews, oldest first) and the rest, newest first. */
export async function getAdminReviews(
  locale: Locale,
  filter: AdminReviewFilter,
  page: number,
): Promise<{ items: ReviewRow[]; counts: Record<AdminReviewFilter, number> }> {
  const db = getDb();
  const order = filter === "queue" ? sql`coalesce(r.reported_at, r.created_at)` : sql`r.created_at DESC`;
  const offset = Math.max(0, page - 1) * ADMIN_PAGE_SIZE;
  const [items, [counts]] = await Promise.all([
    db.execute<ReviewRow>(reviewQuery(locale, adminFilterSql[filter], sql`ORDER BY ${order} LIMIT ${ADMIN_PAGE_SIZE} OFFSET ${offset}`)),
    db.execute<Record<AdminReviewFilter, number>>(sql`
      SELECT count(*) FILTER (WHERE ${adminFilterSql.queue})::int AS queue,
             count(*) FILTER (WHERE ${adminFilterSql.hidden})::int AS hidden,
             count(*)::int AS all
      FROM reviews r`),
  ]);
  return { items: [...items], counts: counts ?? { queue: 0, hidden: 0, all: 0 } };
}

// ── Emails ─────────────────────────────────────────────────────────

export type ReviewEmailData = ReviewRow & {
  guestEmail: string;
  ownerEmail: string;
  ownerLocale: string | null;
  bookingLocale: Locale;
};

export async function getReviewEmailData(reviewId: string, locale: Locale): Promise<ReviewEmailData | null> {
  const row = await getReviewById(reviewId, locale);
  if (!row) return null;
  const [extra] = await getDb().execute<Pick<ReviewEmailData, "guestEmail" | "ownerEmail" | "ownerLocale" | "bookingLocale">>(sql`
    SELECT coalesce(b.guest_contact->>'email', tu.email) AS "guestEmail", ou.email AS "ownerEmail",
           ou.preferred_locale AS "ownerLocale", b.locale AS "bookingLocale"
    FROM reviews r
    JOIN bookings b ON b.id = r.booking_id
    JOIN users tu ON tu.id = r.tourist_id
    JOIN properties p ON p.id = r.property_id
    JOIN users ou ON ou.id = p.owner_id
    WHERE r.id = ${reviewId}`);
  return extra ? { ...row, ...extra } : null;
}
