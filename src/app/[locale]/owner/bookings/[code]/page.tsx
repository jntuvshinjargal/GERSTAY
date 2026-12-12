import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CancelBookingButton } from "@/components/booking/cancel-button";
import { BookingFacts } from "@/components/booking/facts";
import { ReviewView } from "@/components/reviews/review-view";
import { TwoStepButton } from "@/components/reviews/two-step-button";
import { BookingStatusBadge } from "@/components/dashboard/status-badge";
import { PageHeader, Panel } from "@/components/dashboard/ui";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { arrivalInstant } from "@/lib/booking/policy";
import { formatMnt } from "@/lib/format";
import { todayInMongolia } from "@/lib/listing/dates";
import { inNoShowWindow } from "@/lib/reviews/rules";
import { noShowAction } from "@/server/actions/reviews";
import { requireRole } from "@/server/auth/session";
import { getBooking } from "@/server/queries/bookings";
import { getReviewForBooking } from "@/server/queries/reviews";

export async function generateMetadata({ params }: PageProps<"/[locale]/owner/bookings/[code]">): Promise<Metadata> {
  const { code } = await params;
  return { title: code };
}

export default async function OwnerBookingPage({ params }: PageProps<"/[locale]/owner/bookings/[code]">) {
  const { code } = await params;
  const user = await requireRole("owner");
  const booking = await getBooking({ code }, (await getLocale()) as Locale);
  // Hosts see bookings for their own listings once they're paid (as in the list).
  const neverPaid =
    booking?.status === "pending_payment" || booking?.status === "expired" || (booking?.status === "cancelled" && !booking.paidAt);
  if (!booking || (booking.ownerId !== user.id && user.role !== "admin") || neverPaid) notFound();
  const locale = (await getLocale()) as Locale;
  const [t, bt, rt, format, review] = await Promise.all([
    getTranslations("Dashboard.ownerBookings"),
    getTranslations("Booking"),
    getTranslations("Reviews"),
    getFormatter(),
    getReviewForBooking(booking.id, locale),
  ]);
  const canMarkNoShow =
    !review &&
    (booking.status === "confirmed" || booking.status === "completed") &&
    inNoShowWindow(booking.checkIn, booking.checkOut, todayInMongolia());
  const canCancel = booking.status === "confirmed" && new Date() < arrivalInstant(booking.checkIn, booking.checkInTime);

  return (
    <div className="space-y-6">
      <Link href="/owner/bookings" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary">
        <ArrowLeft aria-hidden className="size-4" />
        {t("back")}
      </Link>
      <PageHeader
        title={booking.propertyName}
        subtitle={`${bt("code")}: ${booking.code}`}
        action={<BookingStatusBadge status={booking.status} />}
      />
      <Panel title={t("detailTitle")}>
        <BookingFacts booking={booking} audience="host" />
      </Panel>
      {review && review.status !== "pending" && (
        <Panel
          title={rt("guestReview")}
          action={
            <Link href="/owner/reviews?show=all" className="text-sm font-medium text-primary hover:underline">
              {rt("allReviews")}
            </Link>
          }
        >
          <div className="p-5">
            <ReviewView review={review} audience="host" pageLocale={locale} />
          </div>
        </Panel>
      )}
      {canMarkNoShow && (
        <Panel title={rt("noShowTitle")}>
          <div className="space-y-4 p-5">
            <p className="text-sm text-muted">{rt("noShowBody")}</p>
            <TwoStepButton
              action={noShowAction.bind(null, booking.code)}
              labels={{ button: rt("noShowButton"), sure: rt("noShowSure"), confirm: rt("noShowConfirm"), keep: bt("keep") }}
              errors={{
                notFound: bt("cancelErrors.notFound"),
                notAllowed: rt("hostErrors.notAllowed"),
                reviewed: rt("hostErrors.reviewed"),
              }}
            />
          </div>
        </Panel>
      )}
      {canCancel && (
        <Panel title={t("cancelTitle")}>
          <div className="space-y-4 p-5">
            <p className="text-sm text-muted">{t("cancelBody", { amount: formatMnt(format, booking.totalMnt) })}</p>
            <CancelBookingButton
              code={booking.code}
              as="host"
              labels={{
                button: t("cancelButton"),
                confirm: t("cancelConfirm"),
                sure: bt("cancelSure"),
                keep: bt("keep"),
                errors: {
                  notFound: bt("cancelErrors.notFound"),
                  notCancellable: bt("cancelErrors.notCancellable"),
                  tooLate: bt("cancelErrors.tooLate"),
                },
              }}
            />
          </div>
        </Panel>
      )}
    </div>
  );
}
