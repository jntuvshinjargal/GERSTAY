import { sql } from "drizzle-orm";
import { boolean, check, date, integer, pgTable, primaryKey, smallint, uuid } from "drizzle-orm/pg-core";
import { roomTypes } from "./properties";

/**
 * Per-night stock and price for each room type. Bookings move units from
 * available → held (unpaid, ~15 min) → booked inside a transaction; the CHECK
 * constraint makes overselling impossible even under concurrency.
 */
export const inventoryDays = pgTable(
  "inventory_days",
  {
    roomTypeId: uuid("room_type_id")
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    unitsTotal: smallint("units_total").notNull(),
    unitsHeld: smallint("units_held").notNull().default(0),
    unitsBooked: smallint("units_booked").notNull().default(0),
    /** Overrides room_types.base_price_mnt for this night (e.g. Naadam week). */
    priceMnt: integer("price_mnt"),
    isClosed: boolean("is_closed").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.roomTypeId, t.date] }),
    check(
      "inventory_days_capacity_ck",
      sql`${t.unitsHeld} >= 0 and ${t.unitsBooked} >= 0 and ${t.unitsHeld} + ${t.unitsBooked} <= ${t.unitsTotal}`,
    ),
  ],
);
