import { CalendarX2, CircleCheckBig, XCircle } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { CheckoutPanel, LatePaymentCheck } from "@/components/booking/checkout-panel";
import { BookingSummary } from "@/components/booking/summary";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/session";
import { enabledProviders } from "@/server/payments/service";
import { getBooking, type BookingDetail } from "@/server/queries/bookings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Booking");
  return { title: t("checkoutTitle"), robots: { index: false } };
}

type Props = PageProps<"/[locale]/checkout/[code]">;

export default function CheckoutPage(props: Props) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-5xl animate-pulse px-4 py-10" aria-hidden />}>
      <CheckoutContent {...props} />
    </Suspense>
  );
}

async function CheckoutContent({ params, searchParams }: Props) {
  const [{ code, locale: rawLocale }, raw] = await Promise.all([params, searchParams]);
  const locale = rawLocale as Locale;
  const user = await requireRole("tourist");
  const booking = await getBooking({ code }, locale);
  if (!booking || booking.touristId !== user.id) notFound();

  const t = await getTranslations("Booking");
  const format = await getFormatter();
  const now = new Date();
  const holdActive =
    booking.status === "pending_payment" && !!booking.holdExpiresAt && new Date(booking.holdExpiresAt) > now;
  const lapsed = booking.status === "expired" || (booking.status === "pending_payment" && !holdActive);

  const summary = (
    <BookingSummary
      name={booking.propertyName}
      image={booking.coverUrl}
      roomName={booking.roomName}
      units={booking.units}
      checkIn={booking.checkIn}
      checkOut={booking.checkOut}
      nights={booking.nights}
      guests={booking.guests}
      totalMnt={booking.totalMnt}
      policy={booking.policy}
      checkInTime={booking.checkInTime}
      checkOutTime={booking.checkOutTime}
      code={booking.code}
      showPolicy={booking.status === "pending_payment"}
      now={now}
    />
  );

  let main: ReactNode;
  if (holdActive) {
    main = (
      <CheckoutPanel
        code={booking.code}
        holdExpiresAt={booking.holdExpiresAt!}
        providers={enabledProviders()}
        returning={raw.return === "stripe" || raw.return === "qpay"}
      />
    );
  } else if (booking.status === "confirmed" || booking.status === "completed") {
    main = (
      <Outcome icon={<CircleCheckBig aria-hidden className="size-7" />} tone="success" title={t("confirmedTitle")} testId="booking-confirmed">
        <p>{t("confirmedBody", { email: booking.contact?.email ?? booking.touristEmail })}</p>
        <Link href={`/tourist/trips/${booking.code}`} className={cn(buttonVariants({ variant: "primary" }), "mt-5")}>
          {t("viewTrip")}
        </Link>
      </Outcome>
    );
  } else if (lapsed) {
    main = (
      <Outcome icon={<CalendarX2 aria-hidden className="size-7" />} tone="muted" title={t("expiredTitle")} testId="booking-expired">
        <p>{t("expiredBody")}</p>
        <Link href={rebookHref(booking)} className={cn(buttonVariants({ variant: "primary" }), "mt-5")}>
          {t("bookAgain")}
        </Link>
        <LatePaymentCheck code={booking.code} />
      </Outcome>
    );
  } else {
    main = (
      <Outcome icon={<XCircle aria-hidden className="size-7" />} tone="muted" title={t("cancelledTitle")} testId="booking-cancelled">
        {booking.cancellationReason === "unavailable" && (
          <p>{t("unavailableBody", { amount: formatMnt(format, booking.refundedMnt + booking.refundPendingMnt) })}</p>
        )}
        <Link href={rebookHref(booking)} className={cn(buttonVariants({ variant: "outline" }), "mt-5")}>
          {t("bookAgain")}
        </Link>
      </Outcome>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t(holdActive ? "checkoutTitle" : "bookingTitle")}</h1>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div>{main}</div>
        <aside className="lg:sticky lg:top-24 lg:self-start">{summary}</aside>
      </div>
    </div>
  );
}

const rebookHref = (b: BookingDetail) =>
  `/stays/${b.slug}?${new URLSearchParams({ checkIn: b.checkIn, checkOut: b.checkOut, guests: String(b.guests) })}`;

function Outcome({
  icon,
  tone,
  title,
  testId,
  children,
}: {
  icon: ReactNode;
  tone: "success" | "muted";
  title: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-6" data-testid={testId}>
      <span
        className={cn(
          "flex size-12 items-center justify-center rounded-2xl",
          tone === "success" ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300" : "bg-surface-muted text-muted",
        )}
      >
        {icon}
      </span>
      <h2 className="mt-4 text-xl font-semibold">{title}</h2>
      <div className="mt-2 text-muted">{children}</div>
    </section>
  );
}
