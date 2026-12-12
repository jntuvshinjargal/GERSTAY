import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { CancellationPolicy } from "@/lib/booking/policy";
import type { Locale } from "@/i18n/routing";
import { getDb } from "@/server/db";
import type { BookingStatus } from "./dashboard";

export type BookingDetail = {
  id: string;
  code: string;
  status: BookingStatus;
  touristId: string;
  ownerId: string;
  propertyId: string;
  slug: string;
  propertyName: string;
  propertyType: string;
  aimag: string | null;
  soum: string | null;
  addressLine: string | null;
  coverUrl: string | null;
  roomName: string;
  units: number;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  totalMnt: number;
  holdExpiresAt: string | null;
  locale: Locale;
  contact: { name: string; email: string; phone?: string } | null;
  specialRequests: string | null;
  policy: CancellationPolicy;
  checkInTime: string;
  checkOutTime: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  /** The payment that went through, if any. */
  paidWith: "qpay" | "stripe" | null;
  paidAt: string | null;
  refundedMnt: number;
  /** Refund rows not yet confirmed by the provider (or waiting for staff). */
  refundPendingMnt: number;
  refundFailed: boolean;
  touristEmail: string;
  touristName: string;
  ownerEmail: string;
  ownerName: string;
  ownerLocale: Locale;
};

/**
 * One booking with everything the checkout, trip and host pages and the
 * emails show. Names come in `locale`, falling back to English. Callers check
 * who may see it.
 */
export async function getBooking(by: { code: string } | { id: string }, locale: Locale): Promise<BookingDetail | null> {
  if ("code" in by && !/^GS-[A-Z2-9]{6}$/.test(by.code)) return null;
  if ("id" in by && !z.uuid().safeParse(by.id).success) return null;
  const where = "code" in by ? sql`b.code = ${by.code}` : sql`b.id = ${by.id}`;
  const [row] = await getDb().execute<BookingDetail>(sql`
    SELECT b.id, b.code, b.status, b.tourist_id AS "touristId", p.owner_id AS "ownerId", p.id AS "propertyId",
           p.slug, p.type AS "propertyType", p.aimag, p.soum, p.address_line AS "addressLine",
           pt.name AS "propertyName",
           (SELECT i.url FROM property_images i WHERE i.property_id = p.id
            ORDER BY i.is_cover DESC, i.sort_order LIMIT 1) AS "coverUrl", coalesce(rt.name, '') AS "roomName", coalesce(bi.units, 1)::int AS units,
           b.check_in::text AS "checkIn", b.check_out::text AS "checkOut", (b.check_out - b.check_in)::int AS nights,
           (b.guests_adults + b.guests_children)::int AS guests, b.total_mnt AS "totalMnt",
           to_json(b.hold_expires_at)#>>'{}' AS "holdExpiresAt", b.locale, b.guest_contact AS contact,
           b.special_requests AS "specialRequests", p.cancellation_policy AS policy,
           to_char(p.check_in_time, 'HH24:MI') AS "checkInTime", to_char(p.check_out_time, 'HH24:MI') AS "checkOutTime",
           to_json(b.cancelled_at)#>>'{}' AS "cancelledAt", b.cancellation_reason AS "cancellationReason", to_json(b.created_at)#>>'{}' AS "createdAt",
           pay.provider AS "paidWith", to_json(pay.paid_at)#>>'{}' AS "paidAt",
           coalesce(rf.done, 0)::int AS "refundedMnt", coalesce(rf.waiting, 0)::int AS "refundPendingMnt",
           coalesce(rf.failed, false) AS "refundFailed",
           tu.email AS "touristEmail", tu.name AS "touristName",
           ou.email AS "ownerEmail", ou.name AS "ownerName", ou.preferred_locale AS "ownerLocale"
    FROM bookings b
    JOIN properties p ON p.id = b.property_id
    JOIN users tu ON tu.id = b.tourist_id
    JOIN users ou ON ou.id = p.owner_id
    JOIN LATERAL (SELECT x.name FROM property_translations x WHERE x.property_id = p.id
                  ORDER BY (x.locale = ${locale}) DESC, (x.locale = 'en') DESC, x.locale LIMIT 1) pt ON true
    LEFT JOIN LATERAL (SELECT room_type_id, units FROM booking_items WHERE booking_id = b.id LIMIT 1) bi ON true
    LEFT JOIN LATERAL (SELECT x.name FROM room_type_translations x WHERE x.room_type_id = bi.room_type_id
                       ORDER BY (x.locale = ${locale}) DESC, (x.locale = 'en') DESC, x.locale LIMIT 1) rt ON true
    LEFT JOIN LATERAL (SELECT id, provider, paid_at FROM payments
                       WHERE booking_id = b.id AND paid_at IS NOT NULL ORDER BY paid_at LIMIT 1) pay ON true
    LEFT JOIN LATERAL (SELECT sum(amount) FILTER (WHERE status = 'succeeded') AS done,
                              sum(amount) FILTER (WHERE status = 'pending') AS waiting,
                              bool_or(status = 'failed') AS failed
                       FROM refunds WHERE payment_id = pay.id) rf ON true
    WHERE ${where}`);
  return row ?? null;
}
