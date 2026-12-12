import "server-only";
import { getFormatter, getTranslations } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";
import { formatStayRange } from "@/lib/format";
import { reviewDeadline } from "@/lib/reviews/rules";
import { appUrl } from "@/server/app-url";
import { getBooking } from "@/server/queries/bookings";
import { getReviewEmailData } from "@/server/queries/reviews";
import { layout, sendEmail } from "./index";

const asLocale = (l: string | null | undefined): Locale =>
  (routing.locales as readonly string[]).includes(l ?? "") ? (l as Locale) : routing.defaultLocale;

const clip = (text: string, max = 400) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

/** After check-out: asks the guest, in the language they booked in, how the stay was. */
export async function sendReviewRequest(bookingId: string): Promise<void> {
  const locale = asLocale((await getBooking({ id: bookingId }, "en"))?.locale);
  const b = await getBooking({ id: bookingId }, locale);
  if (!b || b.status !== "completed") return;
  const t = await getTranslations({ locale, namespace: "Email" });
  const format = await getFormatter({ locale });
  const deadline = format.dateTime(new Date(`${reviewDeadline(b.checkOut)}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" });
  await sendEmail({
    to: b.contact?.email || b.touristEmail,
    tag: "review-request",
    subject: t("reviewRequest.subject", { stay: b.propertyName }),
    ...layout({
      lang: locale,
      heading: t("reviewRequest.heading"),
      intro: t("reviewRequest.intro", { stay: b.propertyName }),
      rows: [
        [t("code"), b.code],
        [t("stay"), b.propertyName],
        [t("dates"), `${formatStayRange(format, b.checkIn, b.checkOut)} · ${t("nights", { count: b.nights })}`],
      ],
      note: t("reviewRequest.note", { date: deadline }),
      cta: { label: t("reviewRequest.cta"), href: `${appUrl()}/${locale}/tourist/trips/${b.code}#review` },
      footer: t("footer"),
    }),
  });
}

/** A review went live: tell the host, in their language. */
export async function sendNewReviewToHost(reviewId: string): Promise<void> {
  const peek = await getReviewEmailData(reviewId, "en");
  if (!peek || peek.status !== "published") return;
  const locale = asLocale(peek.ownerLocale);
  const r = locale === "en" ? peek : await getReviewEmailData(reviewId, locale);
  if (!r) return;
  const t = await getTranslations({ locale, namespace: "Email" });
  await sendEmail({
    to: r.ownerEmail,
    tag: "host-new-review",
    subject: t("newReview.subject", { stay: r.propertyName, rating: r.rating }),
    ...layout({
      lang: locale,
      heading: t("newReview.heading"),
      intro: t("newReview.intro", { guest: r.author, stay: r.propertyName }),
      rows: [
        [t("code"), r.code],
        [t("rating"), `${stars(r.rating)} (${r.rating}/5)`],
        ...(r.body ? ([[t("review"), clip(r.body)]] as [string, string][]) : []),
      ],
      note: t("newReview.note"),
      cta: { label: t("newReview.cta"), href: `${appUrl()}/${locale}/owner/reviews` },
      footer: t("footer"),
    }),
  });
}

/** The host replied (first time only): tell the guest, in the language they booked in. */
export async function sendReplyToGuest(reviewId: string): Promise<void> {
  const peek = await getReviewEmailData(reviewId, "en");
  if (!peek?.ownerReply) return;
  const locale = asLocale(peek.bookingLocale);
  const r = locale === "en" ? peek : await getReviewEmailData(reviewId, locale);
  if (!r?.ownerReply) return;
  const t = await getTranslations({ locale, namespace: "Email" });
  await sendEmail({
    to: r.guestEmail,
    tag: "review-reply",
    subject: t("reviewReply.subject", { stay: r.propertyName }),
    ...layout({
      lang: locale,
      heading: t("reviewReply.heading", { stay: r.propertyName }),
      intro: t("reviewReply.intro"),
      rows: [
        ...(r.body ? ([[t("yourReview"), clip(r.body, 200)]] as [string, string][]) : []),
        [t("hostReply"), clip(r.ownerReply, 800)],
      ],
      cta: { label: t("reviewReply.cta"), href: `${appUrl()}/${locale}/stays/${r.slug}#reviews` },
      footer: t("footer"),
    }),
  });
}

/** The host marked the stay a no-show: tell the guest, so a mistake can be raised. */
export async function sendNoShowNotice(bookingId: string): Promise<void> {
  const locale = asLocale((await getBooking({ id: bookingId }, "en"))?.locale);
  const b = await getBooking({ id: bookingId }, locale);
  if (!b || b.status !== "no_show") return;
  const t = await getTranslations({ locale, namespace: "Email" });
  const format = await getFormatter({ locale });
  await sendEmail({
    to: b.contact?.email || b.touristEmail,
    tag: "booking-no-show",
    subject: t("noShow.subject", { stay: b.propertyName }),
    ...layout({
      lang: locale,
      heading: t("noShow.heading"),
      intro: t("noShow.intro", { stay: b.propertyName, code: b.code }),
      rows: [
        [t("code"), b.code],
        [t("stay"), b.propertyName],
        [t("dates"), formatStayRange(format, b.checkIn, b.checkOut)],
      ],
      note: t("noShow.note"),
      cta: { label: t("noShow.cta"), href: `${appUrl()}/${locale}/tourist/trips/${b.code}` },
      footer: t("footer"),
    }),
  });
}
