import { ArrowLeft, CreditCard } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { CancelBookingButton } from "@/components/booking/cancel-button";
import { BookingFacts } from "@/components/booking/facts";
import { BookingStatusBadge } from "@/components/dashboard/status-badge";
import { PageHeader, Panel } from "@/components/dashboard/ui";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { refundQuote } from "@/lib/booking/policy";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/session";
import { getBooking } from "@/server/queries/bookings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Booking");
  return { title: t("tripTitle") };
}

export default async function TripPage({ params }: PageProps<"/[locale]/tourist/trips/[code]">) {
  const { code } = await params;
  const user = await requireRole("tourist");
  const booking = await getBooking({ code }, (await getLocale()) as Locale);
  if (!booking || booking.touristId !== user.id) notFound();
  await connection();

  const [t, nav, policyT, format] = await Promise.all([
    getTranslations("Booking"),
    getTranslations("Dashboard.nav"),
    getTranslations("Listing.policy"),
    getFormatter(),
  ]);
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
