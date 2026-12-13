import { sql } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { htmlLang, locales, routing } from "@/i18n/routing";
import { appUrl } from "@/server/app-url";
import { getDb } from "@/server/db";
import { log } from "@/server/log";

/**
 * /sitemap.xml: the public pages and every published stay, in all three
 * languages, each entry listing its language alternates. Rebuilt hourly.
 */
async function publishedStays(): Promise<{ slug: string; updatedAt: string }[]> {
  "use cache";
  try {
    const rows = await getDb().execute<{ slug: string; updatedAt: string }>(sql`
      SELECT slug, to_json(updated_at)#>>'{}' AS "updatedAt"
      FROM properties WHERE status = 'published' ORDER BY slug`);
    cacheLife("hours");
    return [...rows];
  } catch (err) {
    // E.g. a build without database access: retry soon rather than serve no stays for hours.
    log.error("sitemap.stays_failed", { err });
    cacheLife({ stale: 30, revalidate: 60, expire: 300 });
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const entry = (path: string, extra: Partial<MetadataRoute.Sitemap[number]> = {}): MetadataRoute.Sitemap =>
    locales.map((l) => ({
      url: `${base}/${l}${path}`,
      alternates: {
        languages: {
          ...Object.fromEntries(locales.map((x) => [htmlLang[x], `${base}/${x}${path}`])),
          "x-default": `${base}/${routing.defaultLocale}${path}`,
        },
      },
      ...extra,
    }));
  const stays = await publishedStays();
  return [
    ...entry("", { changeFrequency: "daily", priority: 1 }),
    ...entry("/search", { changeFrequency: "daily", priority: 0.8 }),
    ...entry("/explore", { changeFrequency: "weekly", priority: 0.7 }),
    ...entry("/signup/owner", { changeFrequency: "monthly", priority: 0.4 }),
    ...stays.flatMap((s) => entry(`/stays/${s.slug}`, { lastModified: s.updatedAt, changeFrequency: "weekly", priority: 0.9 })),
  ];
}
