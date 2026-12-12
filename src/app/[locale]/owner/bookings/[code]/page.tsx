import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CancelBookingButton } from "@/components/booking/cancel-button";
import { BookingFacts } from "@/components/booking/facts";
import { BookingStatusBadge } from "@/components/dashboard/status-badge";
import { PageHeader, Panel } from "@/components/dashboard/ui";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { arrivalInstant } from "@/lib/booking/policy";
import { formatMnt } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getBooking } from "@/server/queries/bookings";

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
  const [t, bt, format] = await Promise.all([getTranslations("Dashboard.ownerBookings"), getTranslations("Booking"), getFormatter()]);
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
