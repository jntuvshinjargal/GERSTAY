import "server-only";
import { sql } from "drizzle-orm";
import { cache } from "react";
import type { Locale } from "@/i18n/routing";
import type { CancellationPolicy, PropertyType } from "@/lib/listing/schemas";
import { MAX_UNITS } from "@/lib/search/params";
import type { CurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";

// Public stay page reads. A stay is visible when it is published; its host
// and admins may also preview it in any other status.

const SLUG = /^[a-z0-9-]{1,120}$/;

/** The locale whose row a translated text came from, so the page can set `lang`. */
type Localized<T> = T & { locale: Locale };

export type StayDetail = {
  id: string;
  slug: string;
  type: PropertyType;
  status: "draft" | "pending_review" | "published" | "suspended";
  ownerId: string;
  lat: number;
  lng: number;
  aimag: string | null;
  soum: string | null;
  city: string | null;
  addressLine: string | null;
  starRating: number | null;
  seasonStartMonth: number | null;
  seasonEndMonth: number | null;
  checkInTime: string;
  checkOutTime: string;
  cancellationPolicy: CancellationPolicy;
  avgRating: number | null;
  reviewCount: number;
  text: Localized<{
    name: string;
    shortDescription: string | null;
    description: string | null;
    houseRules: string | null;
  }>;
  host: { name: string; verified: boolean; since: string; listings: number };
  images: { id: string; url: string; alt: string | null }[];
  amenities: { code: string; icon: string | null; label: string }[];
  rooms: StayRoom[];
  /** True when the viewer sees it only because they host or administer it. */
  isPreview: boolean;
};

export type StayRoom = {
  id: string;
  name: string;
  description: string | null;
  maxGuests: number;
  totalUnits: number;
  basePriceMnt: number;
  minNights: number;
  beds: { type: string; count: number }[];
};

/** The stay at `slug` if `viewer` may see it. Deduplicated per request (metadata + page). */
export const getStay = cache(async (slug: string, locale: Locale, viewer: CurrentUser | null): Promise<StayDetail | null> => {
  if (!SLUG.test(slug)) return null;
  const db = getDb();
  const [p] = await db.execute<Omit<StayDetail, "text" | "host" | "images" | "amenities" | "rooms" | "isPreview">>(sql`
    SELECT p.id, p.slug, p.type, p.status, p.owner_id AS "ownerId",
           ST_Y(p.location) AS lat, ST_X(p.location) AS lng,
           p.aimag, p.soum, p.city, p.address_line AS "addressLine", p.star_rating AS "starRating",
           p.season_start_month AS "seasonStartMonth", p.season_end_month AS "seasonEndMonth",
           to_char(p.check_in_time, 'HH24:MI') AS "checkInTime", to_char(p.check_out_time, 'HH24:MI') AS "checkOutTime",
           p.cancellation_policy AS "cancellationPolicy",
           p.avg_rating::float8 AS "avgRating", p.review_count AS "reviewCount"
    FROM properties p
    WHERE p.slug = ${slug}`);
  if (!p) return null;

  const published = p.status === "published";
  const mayPreview = !!viewer && (viewer.role === "admin" || viewer.id === p.ownerId);
  if (!published && !mayPreview) return null;

  const [text, host, images, amenityRows, rooms] = await Promise.all([
    db.execute<StayDetail["text"]>(sql`
      SELECT x.name, x.short_description AS "shortDescription", x.description,
             x.house_rules AS "houseRules", x.locale
      FROM property_translations x
      WHERE x.property_id = ${p.id}
      ORDER BY (x.locale = ${locale}) DESC, (x.locale = 'en') DESC, x.locale
      LIMIT 1`),
    db.execute<StayDetail["host"]>(sql`
      SELECT op.business_name AS name, (op.verification_status = 'verified') AS verified,
             to_char(u.created_at AT TIME ZONE 'Asia/Ulaanbaatar', 'YYYY-MM-DD') AS since,
             (SELECT count(*) FROM properties q WHERE q.owner_id = op.user_id AND q.status = 'published')::int AS listings
      FROM owner_profiles op JOIN users u ON u.id = op.user_id
      WHERE op.user_id = ${p.ownerId}`),
    db.execute<StayDetail["images"][number]>(sql`
      SELECT i.id, i.url, coalesce(i.alt ->> ${locale}, i.alt ->> 'en') AS alt
      FROM property_images i
      WHERE i.property_id = ${p.id}
      ORDER BY i.is_cover DESC, i.sort_order, i.id`),
    db.execute<{ code: string; icon: string | null; labels: Record<string, string> }>(sql`
      SELECT a.code, a.icon, a.labels
      FROM property_amenities pa JOIN amenities a ON a.id = pa.amenity_id
      WHERE pa.property_id = ${p.id}
      ORDER BY a.id`),
    db.execute<Omit<StayRoom, "name" | "description"> & { texts: Record<string, { name: string; description: string | null }> }>(sql`
      SELECT r.id, r.max_guests AS "maxGuests", r.total_units AS "totalUnits",
             r.base_price_mnt AS "basePriceMnt", r.min_nights AS "minNights",
             coalesce(r.bed_config, '[]'::jsonb) AS beds,
             coalesce((SELECT jsonb_object_agg(x.locale, jsonb_build_object('name', x.name, 'description', x.description))
                        FROM room_type_translations x WHERE x.room_type_id = r.id), '{}'::jsonb) AS texts
      FROM room_types r
      WHERE r.property_id = ${p.id} AND r.is_active
      ORDER BY r.base_price_mnt, r.created_at, r.id`),
  ]);

  return {
    ...p,
    text: text[0] ?? { name: "", shortDescription: null, description: null, houseRules: null, locale: "en" },
    host: host[0] ?? { name: "", verified: false, since: "", listings: 0 },
    images: [...images],
    amenities: amenityRows.map((a) => ({ code: a.code, icon: a.icon, label: a.labels[locale] ?? a.labels.en ?? a.code })),
    rooms: rooms.map(({ texts, ...r }) => {
      const t = texts[locale] ?? texts.en ?? Object.values(texts)[0];
      return { ...r, name: t?.name ?? "", description: t?.description ?? null };
    }),
    isPreview: !published,
  };
});

export type QuoteStatus = "available" | "tooManyGuests" | "minNights" | "offSeason" | "closed" | "soldOut";

export type RoomQuote = {
  roomId: string;
  status: QuoteStatus;
  unitsNeeded: number;
  /** Lowest free units over the stay. */
  unitsLeft: number;
  totalMnt: number;
  nightlyMnt: number;
};

/**
 * What each active room type would cost for the dates and group, and why it
 * can't be booked when it can't. Reasons are checked from the most to the
 * least fundamental, so the guest sees the one they can act on.
 */
export async function getRoomQuotes(
  propertyId: string,
  checkIn: string,
  checkOut: string,
  nights: number,
  guests: number,
): Promise<RoomQuote[]> {
  const rows = await getDb().execute<{
    roomId: string;
    unitsNeeded: number;
    totalUnits: number;
    minNights: number;
    nightlySum: number;
    inSeason: boolean;
    open: boolean;
    unitsLeft: number;
  }>(sql`
    SELECT r.id AS "roomId", ceil(${guests}::numeric / r.max_guests)::int AS "unitsNeeded",
           r.total_units AS "totalUnits", r.min_nights AS "minNights",
           sum(coalesce(i.price_mnt, r.base_price_mnt))::float8 AS "nightlySum",
           bool_and(gerstay_in_season(n::date, p.season_start_month, p.season_end_month)) AS "inSeason",
           bool_and(NOT coalesce(i.is_closed, false)) AS open,
           min(coalesce(i.units_total, r.total_units) - coalesce(i.units_held, 0) - coalesce(i.units_booked, 0))::int AS "unitsLeft"
    FROM room_types r
    JOIN properties p ON p.id = r.property_id
    CROSS JOIN generate_series(${checkIn}::date, ${checkOut}::date - 1, interval '1 day') AS n
    LEFT JOIN inventory_days i ON i.room_type_id = r.id AND i.date = n::date
    WHERE r.property_id = ${propertyId} AND r.is_active
    GROUP BY r.id`);

  return rows.map((r) => {
    const status: QuoteStatus =
      r.unitsNeeded > Math.min(MAX_UNITS, r.totalUnits)
        ? "tooManyGuests"
        : nights < r.minNights
          ? "minNights"
          : !r.inSeason
            ? "offSeason"
            : !r.open
              ? "closed"
              : r.unitsLeft < r.unitsNeeded
                ? "soldOut"
                : "available";
    const totalMnt = r.unitsNeeded * r.nightlySum;
    return {
      roomId: r.roomId,
      status,
      unitsNeeded: r.unitsNeeded,
      unitsLeft: Math.max(0, r.unitsLeft),
      totalMnt,
      nightlyMnt: Math.round(totalMnt / nights),
    };
  });
}

export type StayReview = {
  id: string;
  rating: number;
  body: string | null;
  locale: Locale;
  author: string;
  createdAt: string;
  ownerReply: string | null;
};

export type ReviewSummary = {
  cleanliness: number | null;
  location: number | null;
  value: number | null;
  hospitality: number | null;
};

/** Published reviews (newest first) and the average sub-ratings. Authors show as "First L." */
export async function getStayReviews(
  propertyId: string,
  { limit = 6, offset = 0 }: { limit?: number; offset?: number } = {},
): Promise<{ items: StayReview[]; summary: ReviewSummary; total: number }> {
  const db = getDb();
  const [items, summary] = await Promise.all([
    db.execute<StayReview>(sql`
      SELECT r.id, r.rating, r.body, r.locale, r.owner_reply AS "ownerReply",
             to_char(r.created_at AT TIME ZONE 'Asia/Ulaanbaatar', 'YYYY-MM-DD') AS "createdAt",
             trim(split_part(u.name, ' ', 1) || ' ' ||
                  coalesce(nullif(left(split_part(u.name, ' ', 2), 1), '') || '.', '')) AS author
      FROM reviews r JOIN users u ON u.id = r.tourist_id
      WHERE r.property_id = ${propertyId} AND r.status = 'published'
      ORDER BY r.created_at DESC, r.id
      LIMIT ${limit} OFFSET ${offset}`),
    db.execute<ReviewSummary & { total: number }>(sql`
      SELECT avg(cleanliness)::float8 AS cleanliness, avg(location)::float8 AS location,
             avg(value)::float8 AS value, avg(hospitality)::float8 AS hospitality, count(*)::int AS total
      FROM reviews WHERE property_id = ${propertyId} AND status = 'published'`),
  ]);
  const { total = 0, ...rest } = summary[0] ?? { cleanliness: null, location: null, value: null, hospitality: null, total: 0 };
  return { items: [...items], summary: rest, total };
}

export type NearbySpot = {
  id: string;
  name: string;
  description: string | null;
  locale: Locale;
  category: string;
  bestSeason: string | null;
  imageUrl: string | null;
  lat: number;
  lng: number;
  distanceKm: number;
};

/** Scenic spots within `radiusKm` of the stay, nearest first. */
export async function getNearbySpots(propertyId: string, locale: Locale, radiusKm = 200, limit = 6): Promise<NearbySpot[]> {
  const rows = await getDb().execute<NearbySpot>(sql`
    SELECT s.id, s.category, s.best_season AS "bestSeason", s.image_url AS "imageUrl",
           ST_Y(s.location) AS lat, ST_X(s.location) AS lng,
           t.name, t.description, t.locale,
           ST_DistanceSphere(s.location, p.location) / 1000 AS "distanceKm"
    FROM properties p
    JOIN scenic_spots s ON ST_DWithin(s.location::geography, p.location::geography, ${radiusKm * 1000})
    JOIN LATERAL (
      SELECT x.name, x.description, x.locale FROM scenic_spot_translations x
      WHERE x.spot_id = s.id
      ORDER BY (x.locale = ${locale}) DESC, (x.locale = 'en') DESC, x.locale
      LIMIT 1
    ) t ON true
    WHERE p.id = ${propertyId}
    ORDER BY "distanceKm"
    LIMIT ${limit}`);
  return [...rows];
}

export async function isFavorite(userId: string, propertyId: string): Promise<boolean> {
  const [row] = await getDb().execute<{ yes: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM favorites WHERE user_id = ${userId} AND property_id = ${propertyId}) AS yes`);
  return !!row?.yes;
}
