import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { propertyText } from "@/server/db/sql";
import type { Locale } from "@/i18n/routing";

export type StayCard = {
  id: string;
  slug: string;
  type: "ger_camp" | "hotel" | "guesthouse" | "hostel" | "lodge" | "homestay";
  name: string;
  shortDescription: string | null;
  aimag: string | null;
  avgRating: number | null;
  reviewCount: number;
  minPriceMnt: number | null;
  coverUrl: string | null;
};

/** Published, featured stays with text in `locale` (falling back to English). */
export async function getFeaturedStays(locale: Locale, limit = 6): Promise<StayCard[]> {
  const rows = await getDb().execute<StayCard>(sql`
    SELECT p.id, p.slug, p.type, p.aimag,
           p.avg_rating::float8                                AS "avgRating",
           p.review_count                                      AS "reviewCount",
           t.name                           AS name,
           t.short_description AS "shortDescription",
           (SELECT min(r.base_price_mnt) FROM room_types r
             WHERE r.property_id = p.id AND r.is_active)       AS "minPriceMnt",
           (SELECT i.url FROM property_images i WHERE i.property_id = p.id
             ORDER BY i.is_cover DESC, i.sort_order LIMIT 1)   AS "coverUrl"
    FROM properties p
    ${propertyText(locale)}
    WHERE p.status = 'published' AND p.is_featured
    ORDER BY p.avg_rating DESC NULLS LAST, p.review_count DESC, p.created_at
    LIMIT ${limit}`);
  return [...rows];
}
