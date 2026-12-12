import "server-only";
import { getFormatter, getTranslations } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";
import { formatMnt, formatStayRange } from "@/lib/format";
import { appUrl } from "@/server/app-url";
import { getBooking, type BookingDetail } from "@/server/queries/bookings";
import { layout, sendEmail } from "./index";

export type BookingEmailKind = "confirmed" | "cancelled" | "unavailable";

const asLocale = (l: string | null | undefined): Locale =>
  (routing.locales as readonly string[]).includes(l ?? "") ? (l as Locale) : routing.defaultLocale;

/**
 * Emails both sides of a booking: the guest in the language they booked in,
 * the host in their preferred language. Runs after the response (via after()).
 */
export async function sendBookingEmails(kind: BookingEmailKind, bookingId: string): Promise<void> {
  const guestLocale = asLocale((await getBooking({ id: bookingId }, "en"))?.locale);
  const forGuest = await getBooking({ id: bookingId }, guestLocale);
  if (!forGuest) return;
  const hostLocale = asLocale(forGuest.ownerLocale);
  const forHost = hostLocale === guestLocale ? forGuest : await getBooking({ id: bookingId }, hostLocale);

  await sendEmail(await guestEmail(kind, forGuest, guestLocale));
  if (kind !== "unavailable" && forHost) await sendEmail(await hostEmail(kind, forHost, hostLocale));
}

async function common(b: BookingDetail, locale: Locale) {
  const t = await getTranslations({ locale, namespace: "Email" });
  const policy = await getTranslations({ locale, namespace: "Listing.policy" });
  const format = await getFormatter({ locale });
  const money = (n: number) => formatMnt(format, n);
  const rows: [string, string][] = [
    [t("code"), b.code],
    [t("stay"), b.propertyName],
    [t("room"), b.units > 1 ? `${b.roomName} × ${b.units}` : b.roomName],
    [t("dates"), `${formatStayRange(format, b.checkIn, b.checkOut)} · ${t("nights", { count: b.nights })}`],
    [t("guests"), String(b.guests)],
    [t("times"), t("timesValue", { checkIn: b.checkInTime, checkOut: b.checkOutTime })],
  ];
  return { t, policy, money, rows, footer: t("footer") };
}

async function guestEmail(kind: BookingEmailKind, b: BookingDetail, locale: Locale) {
  const { t, policy, money, rows, footer } = await common(b, locale);
  const to = b.contact?.email || b.touristEmail;
  const tripUrl = `${appUrl()}/${locale}/tourist/trips/${b.code}`;

  if (kind === "confirmed") {
    return {
      to,
      tag: "booking-confirmed",
      subject: t("confirmed.subject", { stay: b.propertyName }),
      ...layout({
        lang: locale,
        heading: t("confirmed.heading", { stay: b.propertyName }),
        intro: t("confirmed.intro"),
        rows: [...rows, [t("paid"), money(b.totalMnt)]],
        note: `${t("policy")}: ${policy(`${b.policy}.title`)}. ${policy(`${b.policy}.body`)}`,
        cta: { label: t("confirmed.cta"), href: tripUrl },
        footer,
      }),
    };
  }
  if (kind === "unavailable") {
    return {
      to,
      tag: "booking-unavailable",
      subject: t("unavailable.subject"),
      ...layout({
        lang: locale,
        heading: t("unavailable.heading"),
        intro: t("unavailable.intro", { stay: b.propertyName, amount: money(b.totalMnt) }),
        rows,
        cta: { label: t("unavailable.cta"), href: `${appUrl()}/${locale}/stays/${b.slug}` },
        footer,
      }),
    };
  }
  const refund = b.refundedMnt + b.refundPendingMnt;
  return {
    to,
    tag: "booking-cancelled",
    subject: t("cancelled.subject", { stay: b.propertyName }),
    ...layout({
      lang: locale,
      heading: t("cancelled.heading"),
      intro:
        b.cancellationReason === "host"
          ? t("cancelled.byHost", { stay: b.propertyName, code: b.code })
          : t("cancelled.byGuest", { code: b.code }),
      rows: [...rows, [t("refund"), money(refund)]],
      note: refund > 0 ? t("cancelled.refundNote", { amount: money(refund) }) : t("cancelled.noRefund"),
      cta: { label: t("cancelled.cta"), href: tripUrl },
      footer,
    }),
  };
}

async function hostEmail(kind: BookingEmailKind, b: BookingDetail, locale: Locale) {
  const { t, money, rows, footer } = await common(b, locale);
  const guest = b.contact?.name || b.touristName;
  const contact = [b.contact?.email || b.touristEmail, b.contact?.phone].filter(Boolean).join(" · ");
  const hostRows: [string, string][] = [
    ...rows,
    [t("guest"), guest],
    [t("contact"), contact],
    ...(b.specialRequests ? ([[t("requests"), b.specialRequests]] as [string, string][]) : []),
    [t("total"), money(b.totalMnt)],
  ];
  const cta = { label: t("host.cta"), href: `${appUrl()}/${locale}/owner/bookings` };

  if (kind === "confirmed") {
    return {
      to: b.ownerEmail,
      tag: "host-new-booking",
      subject: t("host.newSubject", { stay: b.propertyName, code: b.code }),
      ...layout({
        lang: locale,
        heading: t("host.newHeading"),
        intro: t("host.newIntro", { guest, stay: b.propertyName }),
        rows: hostRows,
        cta,
        footer,
      }),
    };
  }
  return {
    to: b.ownerEmail,
    tag: "host-booking-cancelled",
    subject: t("host.cancelledSubject", { code: b.code }),
    ...layout({
      lang: locale,
      heading: t("host.cancelledHeading"),
      intro:
        b.cancellationReason === "host"
          ? t("host.cancelledByHost", { code: b.code })
          : t("host.cancelledByGuest", { guest, code: b.code }),
      rows: hostRows,
      cta,
      footer,
    }),
  };
}
