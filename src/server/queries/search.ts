import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { Locale } from "@/i18n/routing";
import { MAX_UNITS, PAGE_SIZE, type SearchFilters } from "@/lib/search/params";
import { placeAimags } from "@/lib/search/places";
import { getDb } from "@/server/db";
import { propertyText } from "@/server/db/sql";
import type { StayCard } from "./stays";

// Discovery search. A stay matches when it is published, passes the filters,
// and has at least one active room type that can host the whole group:
//   units needed = ceil(guests / room max guests), at most MAX_UNITS.
// With dates, every night must be in season, not closed, and have that many
// free units; the price is the real sum of nightly prices. Without dates the
// price is the base price. Nights past the stored inventory horizon use the
// room defaults (open, all units free).

export type SearchResult = StayCard & {
  lat: number;
  lng: number;
  /** Price per night for the whole group (average over the stay when dated). */
  nightlyMnt: number;
  /** Total for the stay, when dates are given. */
  totalMnt: number | null;
  unitsNeeded: number;
  distanceKm: number | null;
};

export type SearchResponse = {
  items: SearchResult[];
  total: number;
  page: number;
  pageCount: number;
  /** Aimags the free-text query was read as (shown as a hint). */
  matchedPlaces: string[];
};

const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export async function searchStays(f: SearchFilters, locale: Locale): Promise<SearchResponse> {
  const places = f.q ? placeAimags(f.q) : [];
  const where: SQL[] = [sql`p.status = 'published'`];

  if (f.q) {
    const pattern = likePattern(f.q);
    where.push(sql`(
      ${places.length ? sql`p.aimag IN ${places} OR` : sql``}
      gerstay_fold(coalesce(p.soum, '') || ' ' || coalesce(p.city, '')) LIKE gerstay_fold(${pattern})
      OR EXISTS (
        SELECT 1 FROM property_translations x
        WHERE x.property_id = p.id
          AND gerstay_fold(x.name || ' ' || coalesce(x.short_description, '') || ' ' || coalesce(x.description, ''))
              LIKE gerstay_fold(${pattern})
      )
    )`);
  }
  if (f.aimags.length) where.push(sql`p.aimag IN ${f.aimags}`);
  if (f.types.length) where.push(sql`p.type::text IN ${f.types}`);
  if (f.rating != null) where.push(sql`p.avg_rating >= ${f.rating}`);
  if (f.bbox) {
    const [w, s, e, n] = f.bbox;
    where.push(sql`p.location && ST_MakeEnvelope(${w}, ${s}, ${e}, ${n}, 4326)`);
  }
  if (f.amenities.length) {
    where.push(sql`(
      SELECT count(DISTINCT a.code) FROM property_amenities pa JOIN amenities a ON a.id = pa.amenity_id
      WHERE pa.property_id = p.id AND a.code IN ${f.amenities}
    ) = ${f.amenities.length}`);
  }

  const distance = f.near
    ? sql`ST_DistanceSphere(p.location, ST_SetSRID(ST_MakePoint(${f.near[1]}, ${f.near[0]}), 4326)) / 1000`
    : sql`NULL::float8`;

  const unitsNeeded = sql`ceil(${f.guests}::numeric / r.max_guests)::int`;

  // One row per property: its cheapest room type that fits the group.
  const offers =
    f.checkIn && f.checkOut && f.nights
      ? sql`
        SELECT DISTINCT ON (q.property_id) q.property_id, q.units_needed,
               (q.units_needed * q.nightly_sum)::int8 AS total_mnt,
               round(q.units_needed * q.nightly_sum / ${f.nights}::numeric)::int8 AS nightly_mnt
        FROM (
          SELECT r.property_id, r.id, ${unitsNeeded} AS units_needed,
                 sum(coalesce(i.price_mnt, r.base_price_mnt)) AS nightly_sum,
                 bool_and(
                   gerstay_in_season(n::date, m.season_start_month, m.season_end_month)
                   AND NOT coalesce(i.is_closed, false)
                   AND coalesce(i.units_total, r.total_units) - coalesce(i.units_held, 0) - coalesce(i.units_booked, 0)
                       >= ${unitsNeeded}
                 ) AS ok
          FROM matched m
          JOIN room_types r ON r.property_id = m.id AND r.is_active AND r.min_nights <= ${f.nights}
          CROSS JOIN generate_series(${f.checkIn}::date, ${f.checkOut}::date - 1, interval '1 day') AS n
          LEFT JOIN inventory_days i ON i.room_type_id = r.id AND i.date = n::date
          GROUP BY r.property_id, r.id, r.max_guests
        ) q
        WHERE q.ok AND q.units_needed <= ${MAX_UNITS}
        ORDER BY q.property_id, total_mnt`
      : sql`
        SELECT DISTINCT ON (r.property_id) r.property_id, ${unitsNeeded} AS units_needed,
               NULL::int8 AS total_mnt,
               (${unitsNeeded} * r.base_price_mnt)::int8 AS nightly_mnt
        FROM matched m
        JOIN room_types r ON r.property_id = m.id AND r.is_active
        WHERE ${unitsNeeded} <= least(${MAX_UNITS}, r.total_units)
        ORDER BY r.property_id, nightly_mnt`;

  const priceWhere: SQL[] = [sql`true`];
  if (f.priceMin != null) priceWhere.push(sql`o.nightly_mnt >= ${f.priceMin}`);
  if (f.priceMax != null) priceWhere.push(sql`o.nightly_mnt <= ${f.priceMax}`);

  const order = {
    recommended: sql`m.is_featured DESC, m.avg_rating DESC NULLS LAST, m.review_count DESC, m.created_at`,
    price_asc: sql`o.nightly_mnt, m.avg_rating DESC NULLS LAST`,
    price_desc: sql`o.nightly_mnt DESC, m.avg_rating DESC NULLS LAST`,
    rating: sql`m.avg_rating DESC NULLS LAST, m.review_count DESC`,
    distance: sql`m.distance_km NULLS LAST, m.avg_rating DESC NULLS LAST`,
  }[f.sort];

  const rows = await getDb().execute<SearchResult & { totalCount: number }>(sql`
    WITH matched AS (
      SELECT p.id, p.slug, p.type, p.aimag, p.avg_rating, p.review_count, p.is_featured, p.created_at,
             p.season_start_month, p.season_end_month,
             ST_Y(p.location) AS lat, ST_X(p.location) AS lng,
             ${distance} AS distance_km
      FROM properties p
      WHERE ${sql.join(where, sql` AND `)}
    ),
    offers AS (${offers})
    SELECT m.id, m.slug, m.type, m.aimag, m.lat, m.lng,
           m.avg_rating::float8 AS "avgRating", m.review_count AS "reviewCount",
           m.distance_km AS "distanceKm",
           coalesce(t.name, '') AS name, t.short_description AS "shortDescription",
           (SELECT min(r.base_price_mnt) FROM room_types r WHERE r.property_id = m.id AND r.is_active) AS "minPriceMnt",
           (SELECT i.url FROM property_images i WHERE i.property_id = m.id
             ORDER BY i.is_cover DESC, i.sort_order LIMIT 1) AS "coverUrl",
           o.nightly_mnt::float8 AS "nightlyMnt", o.total_mnt::float8 AS "totalMnt", o.units_needed AS "unitsNeeded",
           count(*) OVER ()::int AS "totalCount"
    FROM matched m
    JOIN offers o ON o.property_id = m.id
    ${propertyText(locale, "m")}
    WHERE ${sql.join(priceWhere, sql` AND `)}
    ORDER BY ${order}
    LIMIT ${PAGE_SIZE} OFFSET ${(f.page - 1) * PAGE_SIZE}`);

  const items = rows.map((row) => {
    const item: SearchResult & { totalCount?: number } = { ...row };
    delete item.totalCount;
    return item;
  });
  let total = rows[0]?.totalCount ?? 0;
  // A page past the end returns no rows; count separately so pagination still works.
  if (!rows.length && f.page > 1) {
    total = (await searchStays({ ...f, page: 1 }, locale)).total;
  }
  return {
    items,
    total,
    page: f.page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    matchedPlaces: places,
  };
}
