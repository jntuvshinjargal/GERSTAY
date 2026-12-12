import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Locale } from "@/i18n/routing";
import { getDb } from "@/server/db";
import { propertyText } from "@/server/db/sql";
import type { StayCard } from "./stays";

// Reads for the explore page: scenic spots and stays around a point.

export type Spot = {
  id: string;
  category: string;
  source: "curated" | "osm" | "wikidata";
  name: string;
  description: string | null;
  /** Locale the name/description came from (may differ from the UI's). */
  locale: Locale;
  bestSeason: string | null;
  imageUrl: string | null;
  isFeatured: boolean;
  lat: number;
  lng: number;
};

export type SpotNear = Spot & { distanceKm: number };
export type StayNear = StayCard & { lat: number; lng: number; distanceKm: number };

const origin = (lat: number, lng: number) => sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;

const spotColumns = sql`
  s.id, s.category, s.source, s.best_season AS "bestSeason", s.image_url AS "imageUrl",
  s.is_featured AS "isFeatured", ST_Y(s.location) AS lat, ST_X(s.location) AS lng,
  t.name, t.description, t.locale`;

const spotText = (locale: Locale) => sql`
  JOIN LATERAL (
    SELECT x.name, x.description, x.locale FROM scenic_spot_translations x
    WHERE x.spot_id = s.id
    ORDER BY (x.locale = ${locale}) DESC, (x.locale = 'en') DESC, x.locale
    LIMIT 1
  ) t ON true`;

export async function getSpot(id: string, locale: Locale): Promise<Spot | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await getDb().execute<Spot>(sql`
    SELECT ${spotColumns} FROM scenic_spots s ${spotText(locale)} WHERE s.id = ${id}`);
  return row ?? null;
}

/** Spots within `radiusKm`, curated and featured ones first among equals, nearest first. */
export async function getSpotsNear(
  lat: number,
  lng: number,
  radiusKm: number,
  locale: Locale,
  { limit = 24, excludeId }: { limit?: number; excludeId?: string } = {},
): Promise<SpotNear[]> {
  const rows = await getDb().execute<SpotNear>(sql`
    SELECT ${spotColumns}, ST_DistanceSphere(s.location, ${origin(lat, lng)}) / 1000 AS "distanceKm"
    FROM scenic_spots s ${spotText(locale)}
    WHERE ST_DWithin(s.location::geography, ${origin(lat, lng)}::geography, ${radiusKm * 1000})
      ${excludeId ? sql`AND s.id <> ${excludeId}` : sql``}
    ORDER BY "distanceKm"
    LIMIT ${limit}`);
  return [...rows];
}

/**
 * Published stays within `radiusKm`, nearest first. When none are that close
 * (a guest far from any stay, or abroad), returns the nearest few anyway and
 * says so with `widened`.
 */
export async function getStaysNear(
  lat: number,
  lng: number,
  radiusKm: number,
  locale: Locale,
  limit = 12,
): Promise<{ stays: StayNear[]; widened: boolean }> {
  const query = (withinKm: number | null) => sql`
    SELECT p.id, p.slug, p.type, p.aimag, ST_Y(p.location) AS lat, ST_X(p.location) AS lng,
           p.avg_rating::float8 AS "avgRating", p.review_count AS "reviewCount",
           coalesce(t.name, '') AS name, t.short_description AS "shortDescription",
           (SELECT min(r.base_price_mnt) FROM room_types r WHERE r.property_id = p.id AND r.is_active) AS "minPriceMnt",
           (SELECT i.url FROM property_images i WHERE i.property_id = p.id ORDER BY i.is_cover DESC, i.sort_order LIMIT 1) AS "coverUrl",
           ST_DistanceSphere(p.location, ${origin(lat, lng)}) / 1000 AS "distanceKm"
    FROM properties p
    ${propertyText(locale)}
    WHERE p.status = 'published'
      ${withinKm != null ? sql`AND ST_DWithin(p.location::geography, ${origin(lat, lng)}::geography, ${withinKm * 1000})` : sql``}
    ORDER BY "distanceKm"
    LIMIT ${withinKm != null ? limit : 4}`;
  const db = getDb();
  const near = await db.execute<StayNear>(query(radiusKm));
  if (near.length) return { stays: [...near], widened: false };
  return { stays: [...(await db.execute<StayNear>(query(null)))], widened: true };
}

/** Curated, featured spots: the "pick a place" shortcuts when location isn't shared. */
export async function getFeaturedSpots(locale: Locale): Promise<Spot[]> {
  const rows = await getDb().execute<Spot>(sql`
    SELECT ${spotColumns} FROM scenic_spots s ${spotText(locale)}
    WHERE s.is_featured
    ORDER BY ST_X(s.location)`);
  return [...rows];
}

/** Every spot and stay, for the overview map. */
export async function getOverview(locale: Locale): Promise<{ spots: Spot[]; stays: StayNear[] }> {
  const db = getDb();
  const [spots, stays] = await Promise.all([
    db.execute<Spot>(sql`SELECT ${spotColumns} FROM scenic_spots s ${spotText(locale)} ORDER BY s.is_featured DESC, s.source`),
    getStaysNear(47, 104, 3000, locale, 200),
  ]);
  return { spots: [...spots], stays: stays.stays };
}
