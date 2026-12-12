import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { bookings } from "./bookings";
import { localeEnum, reviewReportReasonEnum, reviewStatusEnum } from "./enums";
import { properties } from "./properties";
import { users } from "./users";

const rating = (name: string) => smallint(name);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** One review per completed stay: only verified guests can review. */
    bookingId: uuid("booking_id")
      .notNull()
      .unique()
      .references(() => bookings.id, { onDelete: "cascade" }),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    touristId: uuid("tourist_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rating: rating("rating").notNull(),
    cleanliness: rating("cleanliness"),
    location: rating("location"),
    value: rating("value"),
    hospitality: rating("hospitality"),
    body: text("body"),
    locale: localeEnum("locale").notNull(),
    ownerReply: text("owner_reply"),
    ownerRepliedAt: timestamp("owner_replied_at", { withTimezone: true }),
    /** Only published reviews show on stay pages and count towards the rating. */
    status: reviewStatusEnum("status").notNull().default("published"),
    /** Moderator's reason, shown to the guest and host when hidden. */
    moderationNote: text("moderation_note"),
    moderatedAt: timestamp("moderated_at", { withTimezone: true }),
    moderatedBy: uuid("moderated_by").references(() => users.id, { onDelete: "set null" }),
    /** An open report: set by the host (reportedBy) or automatically (reportedBy null). */
    reportReason: reviewReportReasonEnum("report_reason"),
    reportNote: text("report_note"),
    reportedAt: timestamp("reported_at", { withTimezone: true }),
    reportedBy: uuid("reported_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reviews_property_idx").on(t.propertyId, t.createdAt.desc()),
    index("reviews_tourist_idx").on(t.touristId),
    index("reviews_moderation_idx").on(t.reportedAt).where(sql`${t.reportedAt} IS NOT NULL OR ${t.status} = 'pending'`),
    check("reviews_rating_ck", sql`${t.rating} between 1 and 5`),
    check(
      "reviews_subratings_ck",
      sql`coalesce(${t.cleanliness}, 1) between 1 and 5 and coalesce(${t.location}, 1) between 1 and 5 and coalesce(${t.value}, 1) between 1 and 5 and coalesce(${t.hospitality}, 1) between 1 and 5`,
    ),
  ],
);

export const favorites = pgTable(
  "favorites",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.propertyId] })],
);
