import { boolean, char, date, geometry, index, numeric, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { localeEnum, spotCategoryEnum, spotSourceEnum } from "./enums";
import { timestamps } from "./users";

export const scenicSpots = pgTable(
  "scenic_spots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    location: geometry("location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    category: spotCategoryEnum("category").notNull(),
    source: spotSourceEnum("source").notNull().default("curated"),
    /** OSM element id (e.g. "node/123") or Wikidata QID. */
    externalId: text("external_id"),
    imageUrl: text("image_url"),
    /** Free text, e.g. "Jun–Sep". */
    bestSeason: text("best_season"),
    isFeatured: boolean("is_featured").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("scenic_spots_location_gist").using("gist", t.location),
    uniqueIndex("scenic_spots_source_external_idx").on(t.source, t.externalId),
  ],
);

export const scenicSpotTranslations = pgTable(
  "scenic_spot_translations",
  {
    spotId: uuid("spot_id")
      .notNull()
      .references(() => scenicSpots.id, { onDelete: "cascade" }),
    locale: localeEnum("locale").notNull(),
    name: text("name").notNull(),
    description: text("description"),
  },
  (t) => [primaryKey({ columns: [t.spotId, t.locale] })],
);

export const fxRates = pgTable(
  "fx_rates",
  {
    base: char("base", { length: 3 }).notNull(),
    quote: char("quote", { length: 3 }).notNull(),
    date: date("date", { mode: "string" }).notNull(),
    rate: numeric("rate", { precision: 18, scale: 8, mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.base, t.quote, t.date] })],
);
