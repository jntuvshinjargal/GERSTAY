import { sql } from "drizzle-orm";
import {
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { bookingStatusEnum, localeEnum } from "./enums";
import { properties, roomTypes } from "./properties";
import { timestamps, users } from "./users";

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Human-friendly reference, e.g. GS-7K2Q9M. */
    code: text("code").notNull().unique(),
    touristId: uuid("tourist_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "restrict" }),
    checkIn: date("check_in", { mode: "string" }).notNull(),
    checkOut: date("check_out", { mode: "string" }).notNull(),
    guestsAdults: smallint("guests_adults").notNull(),
    guestsChildren: smallint("guests_children").notNull().default(0),
    status: bookingStatusEnum("status").notNull().default("pending_payment"),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    subtotalMnt: integer("subtotal_mnt").notNull(),
    feesMnt: integer("fees_mnt").notNull().default(0),
    taxesMnt: integer("taxes_mnt").notNull().default(0),
    totalMnt: integer("total_mnt").notNull(),
    displayCurrency: char("display_currency", { length: 3 }).notNull().default("MNT"),
    fxRate: numeric("fx_rate", { precision: 18, scale: 8, mode: "number" }),
    locale: localeEnum("locale").notNull().default("en"),
    specialRequests: text("special_requests"),
    guestContact: jsonb("guest_contact").$type<{ name: string; email: string; phone?: string }>(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    ...timestamps,
  },
  (t) => [
    index("bookings_tourist_idx").on(t.touristId, t.createdAt.desc()),
    index("bookings_property_checkin_idx").on(t.propertyId, t.checkIn),
    index("bookings_status_hold_idx").on(t.status, t.holdExpiresAt),
    check("bookings_dates_ck", sql`${t.checkOut} > ${t.checkIn}`),
    check("bookings_guests_ck", sql`${t.guestsAdults} >= 1 and ${t.guestsChildren} >= 0`),
    check(
      "bookings_total_ck",
      sql`${t.totalMnt} = ${t.subtotalMnt} + ${t.feesMnt} + ${t.taxesMnt}`,
    ),
  ],
);

export const bookingItems = pgTable(
  "booking_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    roomTypeId: uuid("room_type_id")
      .notNull()
      .references(() => roomTypes.id, { onDelete: "restrict" }),
    units: smallint("units").notNull(),
    /** Snapshot of each night's price: [{ date, priceMnt }]. */
    nightlyPrices: jsonb("nightly_prices").$type<{ date: string; priceMnt: number }[]>().notNull(),
    lineTotalMnt: integer("line_total_mnt").notNull(),
  },
  (t) => [
    index("booking_items_booking_idx").on(t.bookingId),
    check("booking_items_units_ck", sql`${t.units} > 0`),
  ],
);
