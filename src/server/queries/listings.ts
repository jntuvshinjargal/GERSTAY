import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import type { Locale } from "@/i18n/routing";
import type { BedType, ContentLocale, ListingStatus, PropertyType } from "@/lib/listing/schemas";
import type { CurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { amenities, propertyImages } from "@/server/db/schema";
import { propertyText } from "@/server/db/sql";

// Every editor read goes through an id that was checked by getEditableProperty
// (or that function itself), so a host can never load another host's listing.

const uuid = z.uuid();

export type EditableProperty = {
  id: string;
  ownerId: string;
  slug: string;
  status: ListingStatus;
  seasonStartMonth: number | null;
  seasonEndMonth: number | null;
};

/** The property if `user` may edit it (its host, or an admin); otherwise null. */
export async function getEditableProperty(user: CurrentUser, propertyId: string): Promise<EditableProperty | null> {
  if (!uuid.safeParse(propertyId).success) return null;
  const [row] = await getDb().execute<EditableProperty>(sql`
    SELECT id, owner_id AS "ownerId", slug, status,
           season_start_month AS "seasonStartMonth", season_end_month AS "seasonEndMonth"
    FROM properties
    WHERE id = ${propertyId}
      AND (owner_id = ${user.id} OR ${user.role === "admin"})`);
  return row ?? null;
}

export type ListingText = {
  name: string;
  shortDescription: string | null;
  description: string | null;
  houseRules: string | null;
};

export type EditorListing = EditableProperty & {
  type: PropertyType;
  starRating: number | null;
  aimag: string | null;
  soum: string | null;
  city: string | null;
  addressLine: string | null;
  lat: number;
  lng: number;
  checkInTime: string;
  checkOutTime: string;
  cancellationPolicy: "flexible" | "moderate" | "strict";
  ownerVerified: boolean;
  ownerName: string;
  displayName: string;
  translations: Partial<Record<ContentLocale, ListingText>>;
  amenityIds: number[];
};

/** Deduplicated per request: the editor layout and its tab page both read it. */
export const getEditorListing = cache(async (user: CurrentUser, propertyId: string, locale: Locale): Promise<EditorListing | null> => {
  if (!uuid.safeParse(propertyId).success) return null;
  const db = getDb();
  const [row] = await db.execute<Omit<EditorListing, "translations" | "amenityIds">>(sql`
    SELECT p.id, p.owner_id AS "ownerId", p.slug, p.status, p.type,
           p.star_rating AS "starRating", p.aimag, p.soum, p.city, p.address_line AS "addressLine",
           ST_Y(p.location) AS lat, ST_X(p.location) AS lng,
           p.season_start_month AS "seasonStartMonth", p.season_end_month AS "seasonEndMonth",
           to_char(p.check_in_time, 'HH24:MI')  AS "checkInTime",
           to_char(p.check_out_time, 'HH24:MI') AS "checkOutTime",
           p.cancellation_policy AS "cancellationPolicy",
           (o.verification_status = 'verified') AS "ownerVerified",
           o.business_name AS "ownerName",
           coalesce(t.name, '') AS "displayName"
    FROM properties p
    JOIN owner_profiles o ON o.user_id = p.owner_id
    ${propertyText(locale)}
    WHERE p.id = ${propertyId}
      AND (p.owner_id = ${user.id} OR ${user.role === "admin"})`);
  if (!row) return null;

  const [texts, amenityRows] = await Promise.all([
    db.execute<ListingText & { locale: ContentLocale }>(sql`
      SELECT locale, name, short_description AS "shortDescription", description, house_rules AS "houseRules"
      FROM property_translations WHERE property_id = ${propertyId}`),
    db.execute<{ id: number }>(sql`SELECT amenity_id AS id FROM property_amenities WHERE property_id = ${propertyId}`),
  ]);
  const translations: EditorListing["translations"] = {};
  for (const { locale: l, ...text } of texts) translations[l] = text;
  return { ...row, translations, amenityIds: amenityRows.map((a) => a.id) };
});

export type Amenity = { id: number; code: string; label: string };

export async function getAmenities(locale: Locale): Promise<Amenity[]> {
  const rows = await getDb().select().from(amenities).orderBy(asc(amenities.id));
  return rows.map((a) => ({ id: a.id, code: a.code, label: a.labels[locale] ?? a.labels.en }));
}

export type ListingPhoto = { id: string; url: string; isCover: boolean; sortOrder: number };

export async function getListingPhotos(propertyId: string): Promise<ListingPhoto[]> {
  return getDb()
    .select({ id: propertyImages.id, url: propertyImages.url, isCover: propertyImages.isCover, sortOrder: propertyImages.sortOrder })
    .from(propertyImages)
    .where(eq(propertyImages.propertyId, propertyId))
    .orderBy(asc(propertyImages.sortOrder), asc(propertyImages.id));
}

export type ListingRoom = {
  id: string;
  name: string;
  names: Partial<Record<ContentLocale, string>>;
  maxGuests: number;
  totalUnits: number;
  basePriceMnt: number;
  minNights: number;
  isActive: boolean;
  bedConfig: { type: BedType; count: number }[];
  hasBookings: boolean;
};

export async function getListingRooms(propertyId: string, locale: Locale): Promise<ListingRoom[]> {
  const rows = await getDb().execute<Omit<ListingRoom, "name">>(sql`
    SELECT r.id, r.max_guests AS "maxGuests", r.total_units AS "totalUnits",
           r.base_price_mnt AS "basePriceMnt", r.min_nights AS "minNights",
           r.is_active AS "isActive", coalesce(r.bed_config, '[]'::jsonb) AS "bedConfig",
           coalesce((SELECT jsonb_object_agg(x.locale, x.name) FROM room_type_translations x
                      WHERE x.room_type_id = r.id), '{}'::jsonb) AS names,
           EXISTS (SELECT 1 FROM booking_items bi WHERE bi.room_type_id = r.id) AS "hasBookings"
    FROM room_types r
    WHERE r.property_id = ${propertyId}
    ORDER BY r.created_at, r.id`);
  return rows.map((r) => ({
    ...r,
    name: r.names[locale] ?? r.names.en ?? Object.values(r.names)[0] ?? "",
  }));
}

export type ChecklistKey = "name" | "summary" | "location" | "room" | "photo";
export type Checklist = { items: Record<ChecklistKey, boolean>; complete: boolean; locales: ContentLocale[] };

/** What a listing needs before it can be submitted for review. */
export async function getListingChecklist(propertyId: string): Promise<Checklist> {
  const [row] = await getDb().execute<{
    name: boolean;
    summary: boolean;
    location: boolean;
    room: boolean;
    photo: boolean;
    locales: ContentLocale[] | null;
  }>(sql`
    SELECT
      EXISTS (SELECT 1 FROM property_translations WHERE property_id = p.id AND length(name) >= 2) AS name,
      EXISTS (SELECT 1 FROM property_translations WHERE property_id = p.id
                AND short_description IS NOT NULL AND description IS NOT NULL) AS summary,
      (p.aimag IS NOT NULL) AS location,
      EXISTS (SELECT 1 FROM room_types WHERE property_id = p.id AND is_active) AS room,
      EXISTS (SELECT 1 FROM property_images WHERE property_id = p.id) AS photo,
      (SELECT array_agg(locale::text ORDER BY locale) FROM property_translations WHERE property_id = p.id) AS locales
    FROM properties p WHERE p.id = ${propertyId}`);
  const items = {
    name: !!row?.name,
    summary: !!row?.summary,
    location: !!row?.location,
    room: !!row?.room,
    photo: !!row?.photo,
  };
  return { items, complete: Object.values(items).every(Boolean), locales: row?.locales ?? [] };
}

export type CalendarDay = {
  date: string;
  /** null when no inventory row exists yet: defaults (room units, base price) apply. */
  unitsTotal: number | null;
  unitsHeld: number;
  unitsBooked: number;
  priceMnt: number | null;
  isClosed: boolean;
};

/** Every night from `from` to `to` (inclusive), with stored inventory where it exists. */
export async function getRoomCalendar(roomTypeId: string, from: string, to: string): Promise<CalendarDay[]> {
  const rows = await getDb().execute<CalendarDay>(sql`
    SELECT d::date::text AS date,
           i.units_total AS "unitsTotal",
           coalesce(i.units_held, 0) AS "unitsHeld",
           coalesce(i.units_booked, 0) AS "unitsBooked",
           i.price_mnt AS "priceMnt",
           coalesce(i.is_closed, false) AS "isClosed"
    FROM generate_series(${from}::date, ${to}::date, interval '1 day') AS d
    LEFT JOIN inventory_days i ON i.room_type_id = ${roomTypeId} AND i.date = d::date
    ORDER BY d`);
  return [...rows];
}

export type OwnerListingCard = {
  id: string;
  slug: string;
  name: string;
  type: PropertyType;
  status: ListingStatus;
  aimag: string | null;
  coverUrl: string | null;
  photos: number;
  rooms: number;
  units: number;
  minPriceMnt: number | null;
  locales: ContentLocale[] | null;
  updatedAt: string;
};

export async function getOwnerListingCards(userId: string, locale: Locale): Promise<OwnerListingCard[]> {
  const rows = await getDb().execute<OwnerListingCard>(sql`
    SELECT p.id, p.slug, p.type, p.status, p.aimag, p.updated_at::text AS "updatedAt",
           coalesce(t.name, '') AS name,
           (SELECT i.url FROM property_images i WHERE i.property_id = p.id
             ORDER BY i.is_cover DESC, i.sort_order LIMIT 1) AS "coverUrl",
           (SELECT count(*) FROM property_images i WHERE i.property_id = p.id)::int AS photos,
           (SELECT count(*) FROM room_types r WHERE r.property_id = p.id AND r.is_active)::int AS rooms,
           (SELECT coalesce(sum(r.total_units), 0) FROM room_types r WHERE r.property_id = p.id AND r.is_active)::int AS units,
           (SELECT min(r.base_price_mnt) FROM room_types r WHERE r.property_id = p.id AND r.is_active) AS "minPriceMnt",
           (SELECT array_agg(x.locale::text ORDER BY x.locale) FROM property_translations x WHERE x.property_id = p.id) AS locales
    FROM properties p
    ${propertyText(locale)}
    WHERE p.owner_id = ${userId}
    ORDER BY p.created_at DESC`);
  return [...rows];
}

// ── Admin ────────────────────────────────────────────────────────────

export type AdminListing = {
  id: string;
  name: string;
  type: PropertyType;
  status: ListingStatus;
  aimag: string | null;
  coverUrl: string | null;
  hostName: string;
  hostVerified: boolean;
  rooms: number;
  photos: number;
  updatedAt: string;
};

export async function getAdminListings(locale: Locale, status: ListingStatus | "all"): Promise<AdminListing[]> {
  const rows = await getDb().execute<AdminListing>(sql`
    SELECT p.id, p.type, p.status, p.aimag, p.updated_at::text AS "updatedAt",
           coalesce(t.name, '') AS name,
           o.business_name AS "hostName",
           (o.verification_status = 'verified') AS "hostVerified",
           (SELECT i.url FROM property_images i WHERE i.property_id = p.id
             ORDER BY i.is_cover DESC, i.sort_order LIMIT 1) AS "coverUrl",
           (SELECT count(*) FROM room_types r WHERE r.property_id = p.id AND r.is_active)::int AS rooms,
           (SELECT count(*) FROM property_images i WHERE i.property_id = p.id)::int AS photos
    FROM properties p
    JOIN owner_profiles o ON o.user_id = p.owner_id
    ${propertyText(locale)}
    WHERE ${status === "all" ? sql`true` : sql`p.status = ${status}`}
    ORDER BY (p.status = 'pending_review') DESC, p.updated_at DESC
    LIMIT 200`);
  return [...rows];
}

export type AdminHost = {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  businessName: string;
  businessRegNo: string | null;
  verificationStatus: "pending" | "verified" | "rejected";
  listings: number;
  createdAt: string;
};

export async function getAdminHosts(): Promise<AdminHost[]> {
  const rows = await getDb().execute<AdminHost>(sql`
    SELECT o.user_id AS "userId", u.name, u.email, u.phone,
           o.business_name AS "businessName", o.business_reg_no AS "businessRegNo",
           o.verification_status AS "verificationStatus", o.created_at::text AS "createdAt",
           (SELECT count(*) FROM properties p WHERE p.owner_id = o.user_id)::int AS listings
    FROM owner_profiles o JOIN users u ON u.id = o.user_id
    ORDER BY (o.verification_status = 'pending') DESC, o.created_at DESC
    LIMIT 200`);
  return [...rows];
}
