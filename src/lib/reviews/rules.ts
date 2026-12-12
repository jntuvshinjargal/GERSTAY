/**
 * Review rules shared by the server and the UI. Pure: no I/O.
 *
 * - Only a guest whose stay has ended can review it, once, within
 *   REVIEW_WINDOW_DAYS of check-out. No-shows and cancelled stays can't.
 * - Reviews with contact details (links, emails, phone numbers) wait for a
 *   moderator instead of going live, to protect both sides' privacy.
 * - A host can mark a guest who never arrived as a no-show from the check-in
 *   day until NO_SHOW_WINDOW_DAYS after check-out, unless they reviewed.
 */

export const REVIEW_WINDOW_DAYS = 30;
export const NO_SHOW_WINDOW_DAYS = 7;
export const MAX_REVIEW_BODY = 2000;
export const MAX_REPLY = 1000;
export const MAX_NOTE = 500;

export const subRatingKeys = ["cleanliness", "location", "value", "hospitality"] as const;
export type SubRatingKey = (typeof subRatingKeys)[number];

/** Reasons a host can pick when reporting; "contact_info" is only set automatically. */
export const hostReportReasons = ["offensive", "personal_info", "not_about_stay", "spam", "other"] as const;
export type HostReportReason = (typeof hostReportReasons)[number];
export type ReportReason = HostReportReason | "contact_info";

export type ReviewStatus = "published" | "pending" | "hidden";

/** YYYY-MM-DD + n days. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Last day (inclusive, Mongolian date) a stay can be reviewed. */
export const reviewDeadline = (checkOut: string) => addDays(checkOut, REVIEW_WINDOW_DAYS);

/** Whether a stay that ended on `checkOut` can still be reviewed on `today`. */
export const inReviewWindow = (checkOut: string, today: string) => checkOut <= today && today <= reviewDeadline(checkOut);

/** Whether a host can mark this stay as a no-show on `today`. */
export const inNoShowWindow = (checkIn: string, checkOut: string, today: string) =>
  checkIn <= today && today <= addDays(checkOut, NO_SHOW_WINDOW_DAYS);

const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|mn|cn|io|me|info|biz|ru)\b/i;
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
// Seven or more digits, allowing spaces, dots, dashes and brackets between them.
const PHONE_RE = /(?:\+?\d[\s().-]*){7,}/;
const HANDLE_RE = /(?:wechat|weixin|微信|whatsapp|telegram|viber|instagram|facebook)\s*(?:id)?\s*[:：]?\s*@?[\w.-]{3,}/i;

/** True when text looks like it shares contact details or links. */
export function hasContactInfo(text: string | null | undefined): boolean {
  if (!text) return false;
  return URL_RE.test(text) || EMAIL_RE.test(text) || PHONE_RE.test(text) || HANDLE_RE.test(text);
}

/** Average of the given ratings rounded to 2 decimals, or null. */
export function averageRating(ratings: number[]): number | null {
  if (!ratings.length) return null;
  return Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 100) / 100;
}
