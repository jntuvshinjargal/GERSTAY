"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { aimagCenters } from "@/lib/aimags";
import {
  calendarSchema,
  contentLocales,
  contentSchema,
  createListingSchema,
  detailsSchema,
  formDataToObject,
  LIMITS,
  roomSchema,
  toFieldErrors,
  type ActionResult,
  type ContentLocale,
} from "@/lib/listing/schemas";
import { makeSlug } from "@/lib/listing/slug";
import { getCurrentUser, type CurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import {
  amenities,
  ownerProfiles,
  properties,
  propertyAmenities,
  propertyImages,
  propertyTranslations,
  roomTypes,
  roomTypeTranslations,
} from "@/server/db/schema";
import { localToday, point } from "@/server/db/sql";
import { getEditableProperty, getListingChecklist, type EditableProperty } from "@/server/queries/listings";
import { getStorage, keyFromUrl } from "@/server/storage";
import { log } from "@/server/log";

// Every action re-checks the session and ownership: Server Actions are public
// HTTP endpoints, whatever the UI shows. Ids from the client are validated
// before they reach SQL.

type Fail = { ok: false; error: string; fieldErrors?: Record<string, string> };
const fail = (error: string, fieldErrors?: Record<string, string>): Fail => ({ ok: false, error, fieldErrors });

const uuid = z.uuid();

async function authorize(propertyId: string): Promise<{ user: CurrentUser; property: EditableProperty } | null> {
  const user = await getCurrentUser();
  if (!user || (user.role !== "owner" && user.role !== "admin")) return null;
  const property = await getEditableProperty(user, propertyId);
  return property ? { user, property } : null;
}

/** Listing data shows up across the site (dashboards, home page): refresh it all. */
const touch = () => revalidatePath("/[locale]", "layout");

const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && (err as { code?: string }).code === "23505";

const formLocale = (formData: FormData): Locale => {
  const value = formData.get("locale");
  return routing.locales.includes(value as Locale) ? (value as Locale) : routing.defaultLocale;
};

// ── Create ───────────────────────────────────────────────────────────

/** Step 1 of the wizard: type, name, aimag → draft listing, then the editor. */
export async function createListing(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || (user.role !== "owner" && user.role !== "admin")) return fail("unauthorized");
  const db = getDb();
  const [profile] = await db.select({ id: ownerProfiles.userId }).from(ownerProfiles).where(eq(ownerProfiles.userId, user.id));
  if (!profile) return fail("noHostProfile");

  const parsed = createListingSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return fail("invalid", toFieldErrors(parsed.error));
  const { type, name, aimag } = parsed.data;
  const locale = formLocale(formData);
  const [lat, lng] = aimagCenters[aimag];

  let id: string | undefined;
  for (let attempt = 0; attempt < 3 && !id; attempt++) {
    try {
      id = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(properties)
          .values({
            ownerId: user.id,
            slug: makeSlug(name),
            type,
            aimag,
            location: point(lng, lat) as unknown as { x: number; y: number },
          })
          .returning({ id: properties.id });
        await tx.insert(propertyTranslations).values({ propertyId: row!.id, locale, name });
        return row!.id;
      });
    } catch (err) {
      if (!isUniqueViolation(err)) {
        log.error("listing.create_failed", { err });
        return fail("server");
      }
    }
  }
  if (!id) return fail("server");
  touch();
  redirect({ href: `/owner/properties/${id}`, locale });
  return { ok: true };
}

// ── Details ──────────────────────────────────────────────────────────

export async function updateDetails(propertyId: string, _prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const auth = await authorize(propertyId);
  if (!auth) return fail("notFound");
  const parsed = detailsSchema.safeParse(formDataToObject(formData, ["amenityIds"]));
  if (!parsed.success) return fail("invalid", toFieldErrors(parsed.error));
  const d = parsed.data;

  try {
    await getDb().transaction(async (tx) => {
      await tx
        .update(properties)
        .set({
          type: d.type,
          starRating: d.starRating,
          aimag: d.aimag,
          soum: d.soum,
          city: d.city,
          addressLine: d.addressLine,
          location: point(d.lng, d.lat) as unknown as { x: number; y: number },
          seasonStartMonth: d.seasonStartMonth,
          seasonEndMonth: d.seasonEndMonth,
          checkInTime: d.checkInTime,
          checkOutTime: d.checkOutTime,
          cancellationPolicy: d.cancellationPolicy,
        })
        .where(eq(properties.id, propertyId));

      await tx.delete(propertyAmenities).where(eq(propertyAmenities.propertyId, propertyId));
      if (d.amenityIds.length) {
        const valid = await tx.select({ id: amenities.id }).from(amenities).where(inArray(amenities.id, d.amenityIds));
        if (valid.length) {
          await tx.insert(propertyAmenities).values(valid.map((a) => ({ propertyId, amenityId: a.id })));
        }
      }
    });
  } catch (err) {
    log.error("listing.update_details_failed", { err });
    return fail("server");
  }
  touch();
  return { ok: true };
}

// ── Content (one locale at a time) ───────────────────────────────────

export async function updateContent(
  propertyId: string,
  locale: ContentLocale,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const auth = await authorize(propertyId);
  if (!auth) return fail("notFound");
  if (!contentLocales.includes(locale)) return fail("invalid");
  const parsed = contentSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return fail("invalid", toFieldErrors(parsed.error));
  const { name, ...text } = parsed.data;
  const db = getDb();

  try {
    if (!name) {
      // Clearing every field removes the language, but a listing keeps at least one name.
      const others = await db
        .select({ locale: propertyTranslations.locale })
        .from(propertyTranslations)
        .where(and(eq(propertyTranslations.propertyId, propertyId), sql`${propertyTranslations.locale} <> ${locale}`));
      if (!others.length) return fail("invalid", { name: "lastName" });
      await db
        .delete(propertyTranslations)
        .where(and(eq(propertyTranslations.propertyId, propertyId), eq(propertyTranslations.locale, locale)));
    } else {
      await db
        .insert(propertyTranslations)
        .values({ propertyId, locale, name, ...text, isMachineTranslated: false })
        .onConflictDoUpdate({
          target: [propertyTranslations.propertyId, propertyTranslations.locale],
          set: { name, ...text, isMachineTranslated: false },
        });
    }
    await db.execute(sql`UPDATE properties SET updated_at = now() WHERE id = ${propertyId}`);
  } catch (err) {
    log.error("listing.update_content_failed", { err });
    return fail("server");
  }
  touch();
  return { ok: true };
}

// ── Photos (upload is a Route Handler: Server Actions cap bodies at 1 MB) ──

export async function deletePhoto(propertyId: string, photoId: string): Promise<ActionResult> {
  const auth = await authorize(propertyId);
  if (!auth || !uuid.safeParse(photoId).success) return fail("notFound");
  const db = getDb();
  const [photo] = await db
    .delete(propertyImages)
    .where(and(eq(propertyImages.id, photoId), eq(propertyImages.propertyId, propertyId)))
    .returning();
  if (!photo) return fail("notFound");
  if (photo.isCover) {
    // Promote the next photo so the listing keeps a cover.
    await db.execute(sql`
      UPDATE property_images SET is_cover = true
      WHERE id = (SELECT id FROM property_images WHERE property_id = ${propertyId}
                  ORDER BY sort_order, id LIMIT 1)`);
  }
  const key = keyFromUrl(photo.url);
  if (key) await getStorage().delete(key).catch((err) => log.error("listing.photo_delete_failed", { key, err }));
  touch();
  return { ok: true };
}

export async function setCoverPhoto(propertyId: string, photoId: string): Promise<ActionResult> {
  const auth = await authorize(propertyId);
  if (!auth || !uuid.safeParse(photoId).success) return fail("notFound");
  await getDb().execute(sql`
    UPDATE property_images SET is_cover = (id = ${photoId})
    WHERE property_id = ${propertyId}
      AND EXISTS (SELECT 1 FROM property_images WHERE id = ${photoId} AND property_id = ${propertyId})`);
  touch();
  return { ok: true };
}

/** Moves a photo one place earlier (-1) or later (+1). */
export async function movePhoto(propertyId: string, photoId: string, direction: -1 | 1): Promise<ActionResult> {
  const auth = await authorize(propertyId);
  if (!auth || !uuid.safeParse(photoId).success || (direction !== -1 && direction !== 1)) return fail("notFound");
  await getDb().transaction(async (tx) => {
    const photos = await tx
      .select({ id: propertyImages.id })
      .from(propertyImages)
      .where(eq(propertyImages.propertyId, propertyId))
      .orderBy(propertyImages.sortOrder, propertyImages.id)
      .for("update");
    const from = photos.findIndex((p) => p.id === photoId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= photos.length) return;
    [photos[from], photos[to]] = [photos[to]!, photos[from]!];
    // Renumber densely so later moves stay simple.
    for (const [i, p] of photos.entries()) {
      await tx.update(propertyImages).set({ sortOrder: i }).where(eq(propertyImages.id, p.id));
    }
  });
  touch();
  return { ok: true };
}

// ── Room types ───────────────────────────────────────────────────────

/** Creates (roomId = null) or updates a room type. New rooms get a year of inventory. */
export async function saveRoom(
  propertyId: string,
  roomId: string | null,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const auth = await authorize(propertyId);
  if (!auth) return fail("notFound");
  if (roomId !== null && !uuid.safeParse(roomId).success) return fail("notFound");
  const parsed = roomSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return fail("invalid", toFieldErrors(parsed.error));
  const r = parsed.data;
  const db = getDb();

  try {
    const result = await db.transaction(async (tx): Promise<Fail | null> => {
      let id = roomId;
      if (id) {
        const [existing] = await tx
          .select({ totalUnits: roomTypes.totalUnits })
          .from(roomTypes)
          .where(and(eq(roomTypes.id, id), eq(roomTypes.propertyId, propertyId)))
          .for("update");
        if (!existing) return fail("notFound");

        if (existing.totalUnits !== r.totalUnits) {
          const [{ committed } = { committed: 0 }] = await tx.execute<{ committed: number }>(sql`
            SELECT coalesce(max(units_held + units_booked), 0)::int AS committed
            FROM inventory_days WHERE room_type_id = ${id} AND date >= ${localToday}`);
          if (committed > r.totalUnits) return fail("invalid", { totalUnits: "unitsBelowBooked" });
          // Nights that used the old default follow the new count; nights the
          // host set by hand keep their value unless it no longer fits.
          await tx.execute(sql`
            UPDATE inventory_days
            SET units_total = CASE WHEN units_total = ${existing.totalUnits} THEN ${r.totalUnits}
                                   ELSE least(units_total, ${r.totalUnits}) END
            WHERE room_type_id = ${id} AND date >= ${localToday}`);
        }
        await tx
          .update(roomTypes)
          .set({
            maxGuests: r.maxGuests,
            totalUnits: r.totalUnits,
            basePriceMnt: r.basePriceMnt,
            minNights: r.minNights,
            isActive: r.isActive,
            bedConfig: r.bedConfig,
          })
          .where(eq(roomTypes.id, id));
      } else {
        const [count] = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM room_types WHERE property_id = ${propertyId}`);
        if ((count?.n ?? 0) >= 50) return fail("tooManyRooms");
        const [row] = await tx
          .insert(roomTypes)
          .values({
            propertyId,
            maxGuests: r.maxGuests,
            totalUnits: r.totalUnits,
            basePriceMnt: r.basePriceMnt,
            minNights: r.minNights,
            isActive: r.isActive,
            bedConfig: r.bedConfig,
          })
          .returning({ id: roomTypes.id });
        id = row!.id;
        await tx.execute(sql`
          INSERT INTO inventory_days (room_type_id, date, units_total)
          SELECT ${id}::uuid, d::date, ${r.totalUnits}
          FROM generate_series(${localToday}, ${localToday} + 364, interval '1 day') AS d`);
      }

      for (const locale of contentLocales) {
        const name = r.names[locale];
        if (name) {
          await tx
            .insert(roomTypeTranslations)
            .values({ roomTypeId: id, locale, name })
            .onConflictDoUpdate({ target: [roomTypeTranslations.roomTypeId, roomTypeTranslations.locale], set: { name } });
        } else {
          await tx
            .delete(roomTypeTranslations)
            .where(and(eq(roomTypeTranslations.roomTypeId, id), eq(roomTypeTranslations.locale, locale)));
        }
      }
      await tx.execute(sql`UPDATE properties SET updated_at = now() WHERE id = ${propertyId}`);
      return null;
    });
    if (result) return result;
  } catch (err) {
    log.error("listing.save_room_failed", { err });
    return fail("server");
  }
  touch();
  return { ok: true };
}

export async function deleteRoom(propertyId: string, roomId: string): Promise<ActionResult> {
  const auth = await authorize(propertyId);
  if (!auth || !uuid.safeParse(roomId).success) return fail("notFound");
  const db = getDb();
  const [booked] = await db.execute<{ yes: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM booking_items WHERE room_type_id = ${roomId}) AS yes`);
  if (booked?.yes) return fail("roomHasBookings");
  const deleted = await db
    .delete(roomTypes)
    .where(and(eq(roomTypes.id, roomId), eq(roomTypes.propertyId, propertyId)))
    .returning({ id: roomTypes.id });
  if (!deleted.length) return fail("notFound");
  touch();
  return { ok: true };
}

// ── Availability & rate calendar ─────────────────────────────────────

/** Bulk edit of a date range for one room type. Missing nights are created. */
export async function updateCalendar(
  propertyId: string,
  roomId: string,
  _prev: ActionResult<{ nights: number }> | null,
  formData: FormData,
): Promise<ActionResult<{ nights: number }>> {
  const auth = await authorize(propertyId);
  if (!auth || !uuid.safeParse(roomId).success) return fail("notFound");
  const parsed = calendarSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return fail("invalid", toFieldErrors(parsed.error));
  const { from, to, action, priceMnt, units } = parsed.data;
  const db = getDb();

  const [room] = await db
    .select({ totalUnits: roomTypes.totalUnits })
    .from(roomTypes)
    .where(and(eq(roomTypes.id, roomId), eq(roomTypes.propertyId, propertyId)));
  if (!room) return fail("notFound");

  const [bounds] = await db.execute<{ pastStart: boolean; tooFar: boolean; nights: number }>(sql`
    SELECT ${from}::date < ${localToday} AS "pastStart",
           ${to}::date > ${localToday} + ${LIMITS.calendarHorizonDays}::int AS "tooFar",
           (${to}::date - ${from}::date + 1)::int AS nights`);
  if (!bounds || bounds.pastStart) return fail("invalid", { from: "pastDate" });
  if (bounds.tooFar) return fail("invalid", { to: "tooFar" });
  if (bounds.nights > LIMITS.calendarSpanDays) return fail("invalid", { to: "rangeTooLong" });

  if (action === "setUnits") {
    if (units! > room.totalUnits) return fail("invalid", { units: "unitsAboveRoom" });
    const [conflict] = await db.execute<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM inventory_days
      WHERE room_type_id = ${roomId} AND date BETWEEN ${from}::date AND ${to}::date
        AND units_held + units_booked > ${units}`);
    if (conflict && conflict.n > 0) return fail("invalid", { units: "unitsBelowBooked" });
  }

  const set = {
    setPrice: sql`price_mnt = EXCLUDED.price_mnt`,
    clearPrice: sql`price_mnt = NULL`,
    close: sql`is_closed = true`,
    open: sql`is_closed = false`,
    setUnits: sql`units_total = EXCLUDED.units_total`,
  }[action];

  try {
    await db.execute(sql`
      INSERT INTO inventory_days (room_type_id, date, units_total, price_mnt, is_closed)
      SELECT ${roomId}::uuid, d::date,
             ${action === "setUnits" ? units! : room.totalUnits}::smallint,
             ${action === "setPrice" ? priceMnt! : null}::int,
             ${action === "close"}::boolean
      FROM generate_series(${from}::date, ${to}::date, interval '1 day') AS d
      ON CONFLICT (room_type_id, date) DO UPDATE SET ${set}`);
  } catch (err) {
    log.error("listing.update_calendar_failed", { err });
    return fail("server");
  }
  touch();
  return { ok: true, data: { nights: bounds.nights } };
}

// ── Status ───────────────────────────────────────────────────────────

/** draft → pending_review, once the checklist is complete. */
export async function submitListing(propertyId: string): Promise<ActionResult> {
  const auth = await authorize(propertyId);
  if (!auth) return fail("notFound");
  const checklist = await getListingChecklist(propertyId);
  if (!checklist.complete) return fail("incomplete");
  return transition(propertyId, "draft", "pending_review");
}

/** pending_review → draft (to keep editing before review). */
export async function withdrawListing(propertyId: string): Promise<ActionResult> {
  if (!(await authorize(propertyId))) return fail("notFound");
  return transition(propertyId, "pending_review", "draft");
}

/** published → draft. Going live again needs another review. */
export async function unpublishListing(propertyId: string): Promise<ActionResult> {
  if (!(await authorize(propertyId))) return fail("notFound");
  return transition(propertyId, "published", "draft");
}

async function transition(
  propertyId: string,
  from: EditableProperty["status"],
  to: EditableProperty["status"],
): Promise<ActionResult> {
  // Conditional update: a concurrent change (e.g. an admin approving) wins cleanly.
  const rows = await getDb()
    .update(properties)
    .set({ status: to })
    .where(and(eq(properties.id, propertyId), eq(properties.status, from)))
    .returning({ id: properties.id });
  if (!rows.length) return fail("invalidState");
  touch();
  return { ok: true };
}

/** Deletes a draft that has never been booked, with its photos. */
export async function deleteListing(propertyId: string, locale: Locale): Promise<ActionResult> {
  const auth = await authorize(propertyId);
  if (!auth) return fail("notFound");
  if (auth.property.status !== "draft") return fail("invalidState");
  const db = getDb();
  const [booked] = await db.execute<{ yes: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM bookings WHERE property_id = ${propertyId}) AS yes`);
  if (booked?.yes) return fail("hasBookings");

  const photos = await db.select({ url: propertyImages.url }).from(propertyImages).where(eq(propertyImages.propertyId, propertyId));
  await db.delete(properties).where(and(eq(properties.id, propertyId), eq(properties.status, "draft")));
  const storage = getStorage();
  await Promise.all(
    photos.map(({ url }) => {
      const key = keyFromUrl(url);
      return key ? storage.delete(key).catch(() => undefined) : undefined;
    }),
  );
  touch();
  redirect({ href: "/owner/properties", locale: routing.locales.includes(locale) ? locale : routing.defaultLocale });
  return { ok: true };
}
