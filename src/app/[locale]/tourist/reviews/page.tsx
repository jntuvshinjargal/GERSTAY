import { MessageSquareText, PenLine } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { ReviewView } from "@/components/reviews/review-view";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatStayRange } from "@/lib/format";
import { todayInMongolia } from "@/lib/listing/dates";
import { requireRole } from "@/server/auth/session";
import { getStaysToReview, getTouristReviews } from "@/server/queries/reviews";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.nav");
  return { title: t("reviews") };
}

export default async function TouristReviewsPage() {
  const user = await requireRole("tourist");
  await connection();
  const locale = (await getLocale()) as Locale;
  const [nav, t, format, toWrite, written] = await Promise.all([
    getTranslations("Dashboard.nav"),
    getTranslations("Reviews"),
    getFormatter(),
    getStaysToReview(user.id, locale, todayInMongolia()),
    getTouristReviews(user.id, locale),
  ]);
  const longDate = (d: string) => format.dateTime(new Date(`${d}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" });

  return (
    <div className="space-y-6">
      <PageHeader title={nav("reviews")} subtitle={t("touristSubtitle")} />

      <Panel title={t("toWriteTitle")}>
        {toWrite.length ? (
          <ul className="divide-y divide-border" data-testid="stays-to-review">
            {toWrite.map((s) => (
              <li key={s.bookingId} className="flex flex-wrap items-center gap-4 px-5 py-4">
                {s.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- small thumbnail from our own media route
                  <img src={s.coverUrl} alt="" className="size-14 rounded-xl object-cover" />
                ) : (
                  <span aria-hidden className="size-14 rounded-xl bg-twilight" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{s.propertyName}</p>
                  <p className="text-sm text-muted">
                    {formatStayRange(format, s.checkIn, s.checkOut)} · {t("reviewBy", { date: longDate(s.deadline) })}
                  </p>
                </div>
                <Link href={`/tourist/trips/${s.code}#review`} className={buttonVariants({ variant: "accent", size: "sm" })}>
                  <PenLine aria-hidden />
                  {t("write")}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={PenLine} title={t("toWriteEmpty")} />
        )}
      </Panel>

      <Panel title={t("writtenTitle")}>
        {written.length ? (
          <ul className="divide-y divide-border" data-testid="my-reviews">
            {written.map((r) => (
              <li key={r.id} className="px-5 py-4">
                <Link href={`/tourist/trips/${r.code}`} className="font-semibold hover:text-primary">
                  {r.propertyName}
                </Link>
                <div className="mt-2">
                  <ReviewView review={r} audience="guest" pageLocale={locale} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={MessageSquareText} title={t("writtenEmpty")} />
        )}
      </Panel>
    </div>
  );
}
