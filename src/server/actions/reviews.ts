"use server";

import { getLocale } from "next-intl/server";
import { after } from "next/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { hostReportReasons, MAX_NOTE, MAX_REPLY, MAX_REVIEW_BODY } from "@/lib/reviews/rules";
import { allow } from "@/server/rate-limit";
import { getCurrentUser } from "@/server/auth/session";
import { sendNewReviewToHost, sendNoShowNotice, sendReplyToGuest } from "@/server/email/reviews";
import { getBooking } from "@/server/queries/bookings";
import {
  createReview,
  markNoShow,
  moderateReview,
  replyToReview,
  reportReview,
  type ModerationAction,
  type ReviewError,
} from "@/server/reviews/core";

// ── Guest: write a review ──────────────────────────────────────────

const star = z.coerce.number().int().min(1).max(5);
const optionalStar = z.preprocess((v) => (v === "" || v == null ? undefined : v), star.optional());
const reviewSchema = z.object({
  code: z.string().regex(/^GS-[A-Z2-9]{6}$/),
  rating: star,
  cleanliness: optionalStar,
  location: optionalStar,
  value: optionalStar,
  hospitality: optionalStar,
  body: z.string().trim().max(MAX_REVIEW_BODY).optional(),
});

export type ReviewFormState = {
  error?: ReviewError | "signIn" | "rating" | "rateLimited";
  /** What was typed, so the form keeps it when refused (React resets forms after an action). */
  values?: { rating: string; cleanliness: string; location: string; value: string; hospitality: string; body: string };
};

export async function submitReviewAction(_prev: ReviewFormState, form: FormData): Promise<ReviewFormState> {
  const typed = (k: string) => String(form.get(k) ?? "").slice(0, MAX_REVIEW_BODY + 10);
  const values = {
    rating: typed("rating"),
    cleanliness: typed("cleanliness"),
    location: typed("location"),
    value: typed("value"),
    hospitality: typed("hospitality"),
    body: typed("body"),
  };
  const user = await getCurrentUser();
  if (!user || user.role !== "tourist") return { error: "signIn", values };
  if (!(await allow("review", user.id))) return { error: "rateLimited", values };
  const parsed = reviewSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const ratingIssue = parsed.error.issues.some((i) => i.path[0] === "rating");
    return { error: ratingIssue ? "rating" : "invalid", values };
  }
  const v = parsed.data;
  const locale = (await getLocale()) as Locale;
  const booking = await getBooking({ code: v.code }, locale);
  if (!booking || booking.touristId !== user.id) return { error: "notFound", values };

  const result = await createReview({
    bookingId: booking.id,
    touristId: user.id,
    rating: v.rating,
    cleanliness: v.cleanliness ?? null,
    location: v.location ?? null,
    value: v.value ?? null,
    hospitality: v.hospitality ?? null,
    body: v.body ?? null,
    locale,
  });
  if (!result.ok) return { error: result.error, values };
  if (result.status === "published") after(() => sendNewReviewToHost(result.reviewId));
  redirect({ href: `/tourist/trips/${v.code}?reviewed=1#review`, locale });
  return {};
}

// ── Host: reply, report, no-show ───────────────────────────────────

const uuid = z.uuid();

export type SimpleResult<E extends string> = { ok: true } | { ok: false; error: E };

export async function replyAction(reviewId: string, body: string): Promise<SimpleResult<"notFound" | "notPublished" | "invalid" | "rateLimited">> {
  const user = await getCurrentUser();
  if (!user || (user.role !== "owner" && user.role !== "admin")) return { ok: false, error: "notFound" };
  if (!(await allow("hostReviewAction", user.id))) return { ok: false, error: "rateLimited" };
  if (!uuid.safeParse(reviewId).success) return { ok: false, error: "notFound" };
  const text = String(body ?? "").trim();
  if (text.length > MAX_REPLY) return { ok: false, error: "invalid" };
  const result = await replyToReview(reviewId, { id: user.id, role: user.role }, text || null);
  if (!result.ok) return result;
  if (result.first) after(() => sendReplyToGuest(reviewId));
  return { ok: true };
}

const reportSchema = z.object({
  reason: z.enum(hostReportReasons),
  note: z.string().trim().max(MAX_NOTE).optional(),
});

export async function reportAction(
  reviewId: string,
  reason: string,
  note: string,
): Promise<SimpleResult<"notFound" | "alreadyReported" | "notPublished" | "invalid" | "rateLimited">> {
  const user = await getCurrentUser();
  if (!user || user.role !== "owner") return { ok: false, error: "notFound" };
  if (!(await allow("hostReviewAction", user.id))) return { ok: false, error: "rateLimited" };
  if (!uuid.safeParse(reviewId).success) return { ok: false, error: "notFound" };
  const parsed = reportSchema.safeParse({ reason, note: note || undefined });
  if (!parsed.success || (parsed.data.reason === "other" && !parsed.data.note)) return { ok: false, error: "invalid" };
  return reportReview(reviewId, { id: user.id, role: "owner" }, parsed.data.reason, parsed.data.note ?? null);
}

export async function noShowAction(code: string): Promise<SimpleResult<"notFound" | "notAllowed" | "reviewed">> {
  const user = await getCurrentUser();
  if (!user || (user.role !== "owner" && user.role !== "admin")) return { ok: false, error: "notFound" };
  const booking = await getBooking({ code }, "en");
  if (!booking) return { ok: false, error: "notFound" };
  const result = await markNoShow(booking.id, { id: user.id, role: user.role });
  if (result.ok) after(() => sendNoShowNotice(booking.id));
  return result;
}

// ── Admin: moderation ──────────────────────────────────────────────

const moderationActions = ["approve", "hide", "restore", "dismiss", "removeReply"] as const satisfies readonly ModerationAction[];

export async function moderateAction(
  reviewId: string,
  action: string,
  note: string,
): Promise<SimpleResult<"notFound" | "forbidden" | "notAllowed" | "noteRequired" | "invalid">> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return { ok: false, error: "forbidden" };
  if (!uuid.safeParse(reviewId).success) return { ok: false, error: "notFound" };
  const act = z.enum(moderationActions).safeParse(action);
  if (!act.success || String(note ?? "").length > MAX_NOTE) return { ok: false, error: "invalid" };
  const result = await moderateReview(reviewId, { id: user.id, role: "admin" }, act.data, note || null);
  if (!result.ok) return result;
  if (result.wentLive) after(() => sendNewReviewToHost(reviewId));
  return { ok: true };
}
