import "server-only";
import { sql } from "drizzle-orm";
import type { Locale } from "@/i18n/routing";
import { todayInMongolia } from "@/lib/listing/dates";
import {
  hasContactInfo,
  inNoShowWindow,
  inReviewWindow,
  type HostReportReason,
  type ReviewStatus,
} from "@/lib/reviews/rules";
import { getDb } from "@/server/db";

/**
 * Reviews, host replies, reports, moderation and no-shows.
 *
 * properties.avg_rating / review_count count published reviews only and are
 * recomputed in the same transaction as every change, with the property row
 * locked first so concurrent reviews can't overwrite each other's totals.
 * No Next.js imports: tests/reviews.ts drives this module directly.
 */

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Actor = { id: string; role: "tourist" | "owner" | "admin" };

/** Locks the property row; call before changing its reviews. */
async function lockProperty(tx: Tx, propertyId: string) {
  await tx.execute(sql`SELECT 1 FROM properties WHERE id = ${propertyId} FOR UPDATE`);
}

/** Recomputes the denormalized rating from published reviews. */
export async function refreshRating(tx: Tx, propertyId: string) {
  await tx.execute(sql`
    UPDATE properties p SET
      avg_rating   = r.avg,
      review_count = r.cnt,
      updated_at   = now()
    FROM (SELECT round(avg(rating)::numeric, 2) AS avg, count(*)::int AS cnt
          FROM reviews WHERE property_id = ${propertyId} AND status = 'published') r
    WHERE p.id = ${propertyId}`);
}

// ── Writing a review ───────────────────────────────────────────────

export type ReviewInput = {
  bookingId: string;
  touristId: string;
  rating: number;
  cleanliness?: number | null;
  location?: number | null;
  value?: number | null;
  hospitality?: number | null;
  body?: string | null;
  locale: Locale;
};

export type ReviewError = "notFound" | "notEligible" | "tooEarly" | "tooLate" | "alreadyReviewed" | "invalid";
export type CreateReviewResult = { ok: true; reviewId: string; status: ReviewStatus } | { ok: false; error: ReviewError };

const validRating = (n: unknown, optional: boolean) =>
  (optional && (n === null || n === undefined)) || (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5);

type BookingForReview = { id: string; propertyId: string; touristId: string; status: string; checkIn: string; checkOut: string };

/** Why this guest can or can't review this booking today. */
export function reviewability(b: BookingForReview | undefined, touristId: string, today: string, hasReview: boolean): "ok" | ReviewError {
  if (!b || b.touristId !== touristId) return "notFound";
  if (hasReview) return "alreadyReviewed";
  if (b.status !== "completed" && b.status !== "confirmed") return "notEligible";
  if (b.checkOut > today) return "tooEarly";
  if (!inReviewWindow(b.checkOut, today)) return "tooLate";
  return "ok";
}

export async function createReview(input: ReviewInput, now = new Date()): Promise<CreateReviewResult> {
  if (
    !validRating(input.rating, false) ||
    !validRating(input.cleanliness, true) ||
    !validRating(input.location, true) ||
    !validRating(input.value, true) ||
    !validRating(input.hospitality, true)
  ) {
    return { ok: false, error: "invalid" };
  }
  const body = input.body?.trim() || null;
  const today = todayInMongolia(now);

  return getDb().transaction(async (tx) => {
    // Locks the booking so a no-show mark and a review can't both win.
    const [b] = await tx.execute<BookingForReview>(sql`
      SELECT id, property_id AS "propertyId", tourist_id AS "touristId", status,
             check_in::text AS "checkIn", check_out::text AS "checkOut"
      FROM bookings WHERE id = ${input.bookingId} FOR UPDATE`);
    const [existing] = b ? await tx.execute(sql`SELECT 1 FROM reviews WHERE booking_id = ${b.id}`) : [];
    const verdict = reviewability(b, input.touristId, today, !!existing);
    if (verdict !== "ok") return { ok: false, error: verdict };

    await lockProperty(tx, b!.propertyId);
    // A finished stay the cron hasn't reached yet.
    if (b!.status === "confirmed") {
      await tx.execute(sql`UPDATE bookings SET status = 'completed', updated_at = now() WHERE id = ${b!.id}`);
    }
    const flagged = hasContactInfo(body);
    const status: ReviewStatus = flagged ? "pending" : "published";
    const [row] = await tx.execute<{ id: string }>(sql`
      INSERT INTO reviews (booking_id, property_id, tourist_id, rating, cleanliness, location, value, hospitality,
                           body, locale, status, report_reason, reported_at)
      VALUES (${b!.id}, ${b!.propertyId}, ${input.touristId}, ${input.rating}, ${input.cleanliness ?? null},
              ${input.location ?? null}, ${input.value ?? null}, ${input.hospitality ?? null}, ${body}, ${input.locale},
              ${status}, ${flagged ? "contact_info" : null}, ${flagged ? now.toISOString() : null})
      ON CONFLICT (booking_id) DO NOTHING
      RETURNING id`);
    if (!row) return { ok: false, error: "alreadyReviewed" };
    if (status === "published") await refreshRating(tx, b!.propertyId);
    return { ok: true, reviewId: row.id, status };
  });
}

// ── Host replies and reports ───────────────────────────────────────

type ReviewForHost = { id: string; propertyId: string; ownerId: string; status: ReviewStatus; ownerReply: string | null; reportedAt: string | null };

async function reviewForUpdate(tx: Tx, reviewId: string): Promise<ReviewForHost | undefined> {
  const [r] = await tx.execute<ReviewForHost>(sql`
    SELECT r.id, r.property_id AS "propertyId", p.owner_id AS "ownerId", r.status,
           r.owner_reply AS "ownerReply", r.reported_at::text AS "reportedAt"
    FROM reviews r JOIN properties p ON p.id = r.property_id
    WHERE r.id = ${reviewId}
    FOR UPDATE OF r`);
  return r;
}

export type ReplyResult = { ok: true; first: boolean } | { ok: false; error: "notFound" | "notPublished" | "invalid" };

/** Adds, edits or (with an empty body) removes the host's public reply. */
export async function replyToReview(reviewId: string, actor: Actor, body: string | null): Promise<ReplyResult> {
  const reply = body?.trim() || null;
  return getDb().transaction(async (tx) => {
    const r = await reviewForUpdate(tx, reviewId);
    if (!r || (r.ownerId !== actor.id && actor.role !== "admin")) return { ok: false, error: "notFound" };
    if (r.status !== "published") return { ok: false, error: "notPublished" };
    await tx.execute(sql`
      UPDATE reviews SET owner_reply = ${reply},
             owner_replied_at = ${reply ? sql`coalesce(owner_replied_at, now())` : sql`NULL`},
             updated_at = now()
      WHERE id = ${reviewId}`);
    return { ok: true, first: !r.ownerReply && !!reply };
  });
}

export type ReportResult = { ok: true } | { ok: false; error: "notFound" | "alreadyReported" | "notPublished" };

/** A host asks a moderator to look at a review. The review stays up meanwhile. */
export async function reportReview(reviewId: string, actor: Actor, reason: HostReportReason, note: string | null): Promise<ReportResult> {
  return getDb().transaction(async (tx) => {
    const r = await reviewForUpdate(tx, reviewId);
    if (!r || r.ownerId !== actor.id) return { ok: false, error: "notFound" };
    if (r.status !== "published") return { ok: false, error: "notPublished" };
    if (r.reportedAt) return { ok: false, error: "alreadyReported" };
    await tx.execute(sql`
      UPDATE reviews SET report_reason = ${reason}, report_note = ${note?.trim() || null},
             reported_at = now(), reported_by = ${actor.id}, updated_at = now()
      WHERE id = ${reviewId}`);
    return { ok: true };
  });
}

// ── Moderation ─────────────────────────────────────────────────────

export type ModerationAction = "approve" | "hide" | "restore" | "dismiss" | "removeReply";
export type ModerationResult =
  | { ok: true; status: ReviewStatus; wentLive: boolean }
  | { ok: false; error: "notFound" | "forbidden" | "notAllowed" | "noteRequired" };

const allowedFrom: Record<ModerationAction, ReviewStatus[]> = {
  approve: ["pending"],
  hide: ["published", "pending"],
  restore: ["hidden"],
  dismiss: ["published"],
  removeReply: ["published", "hidden"],
};

/**
 * An admin's decision. Every action except removeReply closes the open
 * report. Hiding needs a note: the guest and host see it.
 */
export async function moderateReview(reviewId: string, actor: Actor, action: ModerationAction, note: string | null): Promise<ModerationResult> {
  if (actor.role !== "admin") return { ok: false, error: "forbidden" };
  const reason = note?.trim() || null;
  if (action === "hide" && !reason) return { ok: false, error: "noteRequired" };

  return getDb().transaction(async (tx) => {
    const [peek] = await tx.execute<{ propertyId: string }>(sql`SELECT property_id AS "propertyId" FROM reviews WHERE id = ${reviewId}`);
    if (!peek) return { ok: false, error: "notFound" };
    await lockProperty(tx, peek.propertyId);
    const r = await reviewForUpdate(tx, reviewId);
    if (!r) return { ok: false, error: "notFound" };
    if (!allowedFrom[action].includes(r.status)) return { ok: false, error: "notAllowed" };
    if (action === "dismiss" && !r.reportedAt) return { ok: false, error: "notAllowed" };
    if (action === "removeReply" && !r.ownerReply) return { ok: false, error: "notAllowed" };

    const next: ReviewStatus =
      action === "approve" || action === "restore" ? "published" : action === "hide" ? "hidden" : r.status;
    const clearReport = action !== "removeReply";
    await tx.execute(sql`
      UPDATE reviews SET
        status = ${next},
        moderation_note = ${action === "hide" ? reason : action === "removeReply" ? sql`moderation_note` : sql`NULL`},
        owner_reply = ${action === "removeReply" ? sql`NULL` : sql`owner_reply`},
        owner_replied_at = ${action === "removeReply" ? sql`NULL` : sql`owner_replied_at`},
        report_reason = ${clearReport ? sql`NULL` : sql`report_reason`},
        report_note   = ${clearReport ? sql`NULL` : sql`report_note`},
        reported_at   = ${clearReport ? sql`NULL` : sql`reported_at`},
        reported_by   = ${clearReport ? sql`NULL` : sql`reported_by`},
        moderated_at = now(), moderated_by = ${actor.id}, updated_at = now()
      WHERE id = ${reviewId}`);
    if (next !== r.status) await refreshRating(tx, r.propertyId);
    return { ok: true, status: next, wentLive: r.status === "pending" && next === "published" };
  });
}

// ── No-shows ───────────────────────────────────────────────────────

export type NoShowResult = { ok: true } | { ok: false; error: "notFound" | "notAllowed" | "reviewed" };

/** The host says the guest never arrived. The payment is kept; the guest can no longer review. */
export async function markNoShow(bookingId: string, actor: Actor, now = new Date()): Promise<NoShowResult> {
  const today = todayInMongolia(now);
  return getDb().transaction(async (tx) => {
    const [b] = await tx.execute<{ ownerId: string; status: string; checkIn: string; checkOut: string }>(sql`
      SELECT p.owner_id AS "ownerId", b.status, b.check_in::text AS "checkIn", b.check_out::text AS "checkOut"
      FROM bookings b JOIN properties p ON p.id = b.property_id
      WHERE b.id = ${bookingId}
      FOR UPDATE OF b`);
    if (!b || (b.ownerId !== actor.id && actor.role !== "admin")) return { ok: false, error: "notFound" };
    if ((b.status !== "confirmed" && b.status !== "completed") || !inNoShowWindow(b.checkIn, b.checkOut, today)) {
      return { ok: false, error: "notAllowed" };
    }
    const [reviewed] = await tx.execute(sql`SELECT 1 FROM reviews WHERE booking_id = ${bookingId}`);
    if (reviewed) return { ok: false, error: "reviewed" };
    await tx.execute(sql`UPDATE bookings SET status = 'no_show', updated_at = now() WHERE id = ${bookingId}`);
    return { ok: true };
  });
}
