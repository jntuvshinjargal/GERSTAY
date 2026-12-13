import { ArrowRight } from "lucide-react";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { StayCard } from "@/components/property/stay-card";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getFeaturedStays, type StayCard as StayCardData } from "@/server/queries/stays";
import { log } from "@/server/log";
import { SectionHeading } from "./section-heading";

export async function FeaturedStays() {
  const t = await getTranslations("Home");
  return (
    <section aria-labelledby="featured-title" className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
      <SectionHeading
        id="featured-title"
        title={t("featuredTitle")}
        subtitle={t("featuredSubtitle")}
        action={
          <Link href="/search" className={buttonVariants({ variant: "outline", size: "sm" })}>
            {t("viewAll")}
            <ArrowRight aria-hidden />
          </Link>
        }
      />
      <Suspense fallback={<StayGridSkeleton />}>
        <FeaturedStayGrid />
      </Suspense>
    </section>
  );
}

async function FeaturedStayGrid() {
  await connection(); // request-time data: availability and prices change
  const [locale, t] = await Promise.all([getLocale(), getTranslations("Home")]);

  let stays: StayCardData[] = [];
  try {
    stays = await getFeaturedStays(locale);
  } catch (err) {
    log.error("featured_stays.unavailable", { err });
  }

  if (stays.length === 0) {
    return (
      <p className="mt-8 rounded-2xl border border-dashed border-border bg-surface p-8 text-center text-muted">
        {t("featuredEmpty")}
      </p>
    );
  }

  return (
    <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {stays.map((stay) => (
        <li key={stay.id}>
          <StayCard stay={stay} />
        </li>
      ))}
    </ul>
  );
}

function StayGridSkeleton() {
  return (
    <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="overflow-hidden rounded-2xl border border-border bg-surface">
          <div className="aspect-[16/10] animate-pulse bg-surface-muted" />
          <div className="space-y-3 p-4">
            <div className="h-4 w-2/3 animate-pulse rounded bg-surface-muted" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-surface-muted" />
            <div className="h-3 w-full animate-pulse rounded bg-surface-muted" />
          </div>
        </li>
      ))}
    </ul>
  );
}
