import { ArrowLeft, Info } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ReserveForm } from "@/components/booking/reserve-form";
import { BookingSummary } from "@/components/booking/summary";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { HOLD_MINUTES } from "@/lib/booking/policy";
import { todayInMongolia } from "@/lib/listing/dates";
import { parseSearchParams } from "@/lib/search/params";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/session";
import { getRoomQuotes, getStay } from "@/server/queries/stay";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Booking");
  return { title: t("metaTitle"), robots: { index: false } };
}

type Props = PageProps<"/[locale]/book/[slug]">;

export default function BookPage(props: Props) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-5xl animate-pulse px-4 py-10" aria-hidden />}>
      <BookContent {...props} />
    </Suspense>
  );
}

async function BookContent({ params, searchParams }: Props) {
  const [{ slug, locale: rawLocale }, raw] = await Promise.all([params, searchParams]);
  const locale = rawLocale as Locale;
  const user = await requireRole("tourist");
  const stay = await getStay(slug, locale, user);
  if (!stay || stay.isPreview) notFound();

  const t = await getTranslations("Booking");
  const quoteT = await getTranslations("Stay.quote");
  const f = parseSearchParams(raw, todayInMongolia());
  const roomId = typeof raw.room === "string" ? raw.room : "";
  const room = stay.rooms.find((r) => r.id === roomId);
  const backHref = `/stays/${stay.slug}${f.checkIn && f.checkOut ? `?checkIn=${f.checkIn}&checkOut=${f.checkOut}&guests=${f.guests}` : ""}`;

  const quote =
    room && f.checkIn && f.checkOut && f.nights
      ? (await getRoomQuotes(stay.id, f.checkIn, f.checkOut, f.nights, f.guests)).find((q) => q.roomId === room.id)
      : undefined;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary">
        <ArrowLeft aria-hidden className="size-4" />
        {t("back")}
      </Link>
      <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">{t("title")}</h1>

      {!room || !quote || quote.status !== "available" ? (
        <div className="mt-6 rounded-2xl border border-border bg-surface p-6" role="alert">
          <p className="flex items-center gap-2 font-semibold">
            <Info aria-hidden className="size-5 text-accent" />
            {t("unavailableTitle")}
          </p>
          {quote && quote.status !== "available" && (
            <p className="mt-2 text-muted">
              {quoteT(quote.status, { nights: room?.minNights ?? 1, guests: room?.maxGuests ?? 1 })}
            </p>
          )}
          {f.dateIssue && <p className="mt-2 text-muted">{t("errors.invalidDates")}</p>}
          <Link href={backHref} className={cn(buttonVariants({ variant: "outline" }), "mt-4")}>
            {t("pickOther")}
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section aria-labelledby="details-title" className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
            <h2 id="details-title" className="mb-5 text-lg font-semibold">
              {t("detailsTitle")}
            </h2>
            <ReserveForm
              hidden={{
                propertyId: stay.id,
                roomTypeId: room.id,
                checkIn: f.checkIn!,
                checkOut: f.checkOut!,
                guests: f.guests,
              }}
              defaults={{ name: user.name, email: user.email }}
              holdMinutes={HOLD_MINUTES}
            />
          </section>
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <BookingSummary
              name={stay.text.name}
              image={stay.images[0]?.url}
              roomName={room.name}
              units={quote.unitsNeeded}
              checkIn={f.checkIn!}
              checkOut={f.checkOut!}
              nights={f.nights!}
              guests={f.guests}
              totalMnt={quote.totalMnt}
              policy={stay.cancellationPolicy}
              checkInTime={stay.checkInTime.slice(0, 5)}
              checkOutTime={stay.checkOutTime.slice(0, 5)}
              showPolicy
            />
          </aside>
        </div>
      )}
    </div>
  );
}
