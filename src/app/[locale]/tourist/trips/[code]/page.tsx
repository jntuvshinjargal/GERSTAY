import { ArrowLeft, CircleCheckBig, CreditCard, UserX } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { CancelBookingButton } from "@/components/booking/cancel-button";
import { ReviewForm } from "@/components/reviews/review-form";
import { ReviewView } from "@/components/reviews/review-view";
import { BookingFacts } from "@/components/booking/facts";
import { BookingStatusBadge } from "@/components/dashboard/status-badge";
import { PageHeader, Panel } from "@/components/dashboard/ui";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { refundQuote } from "@/lib/booking/policy";
import { formatMnt } from "@/lib/format";
import { todayInMongolia } from "@/lib/listing/dates";
import { inReviewWindow, reviewDeadline } from "@/lib/reviews/rules";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/session";
import { getBooking } from "@/server/queries/bookings";
import { getReviewForBooking } from "@/server/queries/reviews";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Booking");
  return { title: t("tripTitle") };
}

export default async function TripPage({ params, searchParams }: PageProps<"/[locale]/tourist/trips/[code]">) {
  const [{ code }, query] = await Promise.all([params, searchParams]);
  const user = await requireRole("tourist");
  const locale = (await getLocale()) as Locale;
  const booking = await getBooking({ code }, locale);
  if (!booking || booking.touristId !== user.id) notFound();
  await connection();

  const [t, nav, policyT, format, rt, review] = await Promise.all([
    getTranslations("Booking"),
    getTranslations("Dashboard.nav"),
    getTranslations("Listing.policy"),
    getFormatter(),
    getTranslations("Reviews"),
    getReviewForBooking(booking.id, locale),
  ]);
  const today = todayInMongolia();
  const canReview =
    !review && (booking.status === "completed" || booking.status === "confirmed") && inReviewWindow(booking.checkOut, today);
  const reviewBy = format.dateTime(new Date(`${reviewDeadline(booking.checkOut)}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" });
  const now = new Date();
  const holdActive = booking.status === "pending_payment" && !!booking.holdExpiresAt && new Date(booking.holdExpiresAt) > now;
  const quote = refundQuote(booking.policy, booking.totalMnt, booking.checkIn, booking.checkInTime, now);
  const deadline = format.dateTime(new Date(quote.deadline), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Ulaanbaatar",
  });

  return (
    <div className="space-y-6">
      <Link href="/tourist/trips" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary">
        <ArrowLeft aria-hidden className="size-4" />
        {nav("trips")}
      </Link>
      <PageHeader
        title={booking.propertyName}
        subtitle={`${t("code")}: ${booking.code}`}
        action={<BookingStatusBadge status={booking.status} />}
      />

      {holdActive && (
        <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="text-sm">{t("awaitingPayment")}</p>
          <Link href={`/checkout/${booking.code}`} className={buttonVariants({ variant: "accent", size: "sm" })}>
            <CreditCard aria-hidden className="size-4" />
            {t("completePayment")}
          </Link>
        </Panel>
      )}

      <Panel title={t("tripTitle")}>
        <BookingFacts booking={booking} audience="guest" />
        <div className="border-t border-border px-5 py-4">
          <Link href={`/stays/${booking.slug}`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
            {t("viewStay")}
          </Link>
        </div>
      </Panel>

      {query.reviewed === "1" && review && (
        <p role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-medium">
          <CircleCheckBig aria-hidden className="size-5 text-emerald-600 dark:text-emerald-400" />
          {review.status === "published" ? rt("thanks") : rt("thanksPending")}
        </p>
      )}
      {review && (
        <Panel title={rt("yourReview")} id="review">
          <div className="p-5">
            <ReviewView review={review} audience="guest" pageLocale={locale} />
          </div>
        </Panel>
      )}
      {canReview && (
        <Panel title={rt("formTitle", { stay: booking.propertyName })} id="review">
          <div className="p-5">
            <ReviewForm code={booking.code} deadline={reviewBy} />
          </div>
        </Panel>
      )}
      {booking.status === "no_show" && (
        <p className="flex items-start gap-2 rounded-2xl border border-border bg-surface p-4 text-sm text-muted">
          <UserX aria-hidden className="mt-0.5 size-4 shrink-0" />
          {rt("noShowGuest")}
        </p>
      )}

      {booking.status === "confirmed" && quote.cancellable && (
        <Panel title={t("cancelTitle")}>
          <div className="space-y-4 p-5">
            <p className="text-sm text-muted">
              {policyT(`${booking.policy}.title`)}: {policyT(`${booking.policy}.body`)}
            </p>
            <p className="text-sm font-medium" data-testid="refund-preview">
              {quote.amountMnt > 0
                ? t("cancelRefund", { amount: formatMnt(format, quote.amountMnt), percent: quote.percent, date: deadline })
                : t("cancelNoRefund")}
            </p>
            <CancelBookingButton
              code={booking.code}
              as="guest"
              labels={{
                button: t("cancelButton"),
                confirm: t("cancelConfirm"),
                sure: t("cancelSure"),
                keep: t("keep"),
                errors: {
                  notFound: t("cancelErrors.notFound"),
                  notCancellable: t("cancelErrors.notCancellable"),
                  tooLate: t("cancelErrors.tooLate"),
                },
              }}
            />
          </div>
        </Panel>
      )}
      {booking.status === "confirmed" && !quote.cancellable && (
        <p className={cn("text-sm text-muted")}>{t("cancelErrors.tooLate")}</p>
      )}
    </div>
  );
}
