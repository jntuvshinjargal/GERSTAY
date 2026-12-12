import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  geometry,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  uuid,
} from "drizzle-orm/pg-core";
import {
  cancellationPolicyEnum,
  localeEnum,
  propertyStatusEnum,
  propertyTypeEnum,
} from "./enums";
import { ownerProfiles, timestamps } from "./users";

export const properties = pgTable(
  "properties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => ownerProfiles.userId, { onDelete: "restrict" }),
    slug: text("slug").notNull().unique(),
    type: propertyTypeEnum("type").notNull(),
    status: propertyStatusEnum("status").notNull().default("draft"),
    location: geometry("location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    addressLine: text("address_line"),
    /** Aimag (province) code from src/lib/aimags.ts; labels are translated in the UI. */
    aimag: text("aimag"),
    /** Soum (district). */
    soum: text("soum"),
    city: text("city"),
    country: text("country").notNull().default("MN"),
    starRating: smallint("star_rating"),
    /** Seasonal opening as month numbers (1–12); null = open all year. */
    seasonStartMonth: smallint("season_start_month"),
    seasonEndMonth: smallint("season_end_month"),
    checkInTime: time("check_in_time").notNull().default("14:00"),
    checkOutTime: time("check_out_time").notNull().default("11:00"),
    cancellationPolicy: cancellationPolicyEnum("cancellation_policy").notNull().default("moderate"),
    isFeatured: boolean("is_featured").notNull().default(false),
    avgRating: numeric("avg_rating", { precision: 3, scale: 2, mode: "number" }),
    reviewCount: integer("review_count").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("properties_location_gist").using("gist", t.location),
    index("properties_status_type_idx").on(t.status, t.type),
    index("properties_owner_idx").on(t.ownerId),
    check("properties_star_rating_ck", sql`${t.starRating} between 1 and 5`),
    check(
      "properties_season_ck",
      sql`(${t.seasonStartMonth} is null and ${t.seasonEndMonth} is null) or (${t.seasonStartMonth} between 1 and 12 and ${t.seasonEndMonth} between 1 and 12)`,
    ),
  ],
);

export const propertyTranslations = pgTable(
  "property_translations",
  {
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    locale: localeEnum("locale").notNull(),
    name: text("name").notNull(),
    shortDescription: text("short_description"),
    description: text("description"),
    houseRules: text("house_rules"),
    isMachineTranslated: boolean("is_machine_translated").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.propertyId, t.locale] }),
    index("property_translations_search_idx").using(
      "gin",
      sql`to_tsvector('simple', ${t.name} || ' ' || coalesce(${t.description}, ''))`,
    ),
  ],
);

export const propertyImages = pgTable(
  "property_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** Alt text per locale: { en, mn, zh }. */
    alt: jsonb("alt").$type<Partial<Record<"en" | "mn" | "zh", string>>>(),
    sortOrder: smallint("sort_order").notNull().default(0),
    isCover: boolean("is_cover").notNull().default(false),
  },
  (t) => [index("property_images_property_idx").on(t.propertyId, t.sortOrder)],
);

export const amenities = pgTable("amenities", {
  id: smallint("id").primaryKey().generatedAlwaysAsIdentity(),
  code: text("code").notNull().unique(),
  icon: text("icon"),
  labels: jsonb("labels").$type<Record<"en" | "mn" | "zh", string>>().notNull(),
});

export const propertyAmenities = pgTable(
  "property_amenities",
  {
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    amenityId: smallint("amenity_id")
      .notNull()
      .references(() => amenities.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.propertyId, t.amenityId] })],
);

export const roomTypes = pgTable(
  "room_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    maxGuests: smallint("max_guests").notNull(),
    bedConfig: jsonb("bed_config").$type<{ type: string; count: number }[]>(),
    /** Number of identical units, e.g. 12 tourist gers. */
    totalUnits: smallint("total_units").notNull(),
    /** Price per night in whole tögrög (MNT has no minor unit in practice). */
    basePriceMnt: integer("base_price_mnt").notNull(),
    minNights: smallint("min_nights").notNull().default(1),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index("room_types_property_idx").on(t.propertyId),
    check("room_types_units_ck", sql`${t.totalUnits} > 0`),
    check("room_types_guests_ck", sql`${t.maxGuests} > 0`),
    check("room_types_price_ck", sql`${t.basePriceMnt} >= 0`),
  ],
);

export const roomTypeTranslations = pgTable(
  "room_type_translations",
  {
    roomTypeId: uuid("room_type_id")
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    locale: localeEnum("locale").notNull(),
    name: text("name").notNull(),
    description: text("description"),
  },
  (t) => [primaryKey({ columns: [t.roomTypeId, t.locale] })],
);
