import { ArrowLeft, Star } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ReviewCard } from "@/components/stay/review-card";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import { getCurrentUser } from "@/server/auth/session";
import { getStay, getStayReviews } from "@/server/queries/stay";
import { alternates } from "@/lib/seo";

type Props = PageProps<"/[locale]/stays/[slug]/reviews">;
const PAGE_SIZE = 20;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, locale } = await params;
  const stay = await getStay(slug, locale as Locale, null);
  if (!stay) return { title: (await getTranslations("NotFound"))("title") };
  const t = await getTranslations("Stay");
  return { title: `${t("reviews")} · ${stay.text.name}`, alternates: alternates(`/stays/${slug}/reviews`, locale as Locale) };
}

export default function StayReviewsPage(props: Props) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-4xl px-4 py-10 sm:px-6" aria-busy />}>
      <Reviews {...props} />
    </Suspense>
  );
}

async function Reviews({ params, searchParams }: Props) {
  const [{ slug, locale: rawLocale }, raw, viewer] = await Promise.all([params, searchParams, getCurrentUser()]);
  const locale = rawLocale as Locale;
  const stay = await getStay(slug, locale, viewer);
  if (!stay) notFound();
  const page = Math.max(1, Math.min(500, Number.parseInt(String(raw.page ?? "1"), 10) || 1));
  const [t, format, reviews] = await Promise.all([
    getTranslations("Stay"),
    getFormatter(),
    getStayReviews(stay.id, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
  ]);
  const pages = Math.max(1, Math.ceil(reviews.total / PAGE_SIZE));
  if (page > pages) notFound();
  const rating = (n: number) => format.number(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const pageHref = (n: number) => (n === 1 ? `/stays/${stay.slug}/reviews` : `/stays/${stay.slug}/reviews?page=${n}`);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href={`/stays/${stay.slug}`} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary">
        <ArrowLeft aria-hidden className="size-4" />
        {stay.text.name}
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">{t("reviews")}</h1>
      {stay.avgRating != null && reviews.total > 0 && (
        <p className="mt-2 flex items-center gap-2 text-lg font-semibold">
          <Star aria-hidden className="size-5 fill-warm text-warm" />
          {rating(stay.avgRating)}
          <span className="text-base font-normal text-muted">{t("reviewCount", { count: reviews.total })}</span>
        </p>
      )}
      {reviews.items.length ? (
        <ul className="mt-8 grid gap-8 sm:grid-cols-2">
          {reviews.items.map((r) => (
            <ReviewCard
              key={r.id}
              review={r}
              pageLocale={locale}
              date={format.dateTime(new Date(`${r.createdAt}T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" })}
              labels={{ rated: t("ratedOutOf", { rating: r.rating }), hostReply: t("hostReply") }}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-8 text-muted">{t("noReviews")}</p>
      )}
      {pages > 1 && (
        <nav aria-label={t("reviewPages")} className="mt-10 flex items-center justify-between gap-4">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })} rel="prev">
              {t("newerReviews")}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted">{t("pageOf", { page, pages })}</span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className={cn(buttonVariants({ variant: "outline", size: "sm" }))} rel="next">
              {t("olderReviews")}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
