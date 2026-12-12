import "server-only";
import { sql } from "drizzle-orm";
import type { Locale } from "@/i18n/routing";

/** PostGIS point from WGS84 coordinates. */
export const point = (lng: number, lat: number) => sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;

/**
 * LEFT JOIN LATERAL that picks one property_translations row for `p` as `t`:
 * the requested locale, else English, else any. Hosts may write in a single
 * language, so a listing always has a name in every UI language.
 */
export const propertyText = (locale: Locale, alias = "p") => sql`
  LEFT JOIN LATERAL (
    SELECT x.name, x.short_description, x.locale
    FROM property_translations x
    WHERE x.property_id = ${sql.raw(alias)}.id
    ORDER BY (x.locale = ${locale}) DESC, (x.locale = 'en') DESC, x.locale
    LIMIT 1
  ) t ON true`;

/** Today's date in Mongolia (UTC+8), regardless of the database session's time zone. */
export const localToday = sql`(now() AT TIME ZONE 'Asia/Ulaanbaatar')::date`;
