import { MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { HostReviewActions } from "@/components/reviews/host-review-actions";
import { ReviewView } from "@/components/reviews/review-view";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/session";
import { getOwnerReviews, ownerReviewFilters, type OwnerReviewFilter } from "@/server/queries/reviews";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.nav");
  return { title: t("reviews") };
}

export default async function OwnerReviewsPage({ searchParams }: PageProps<"/[locale]/owner/reviews">) {
  const user = await requireRole("owner");
  const raw = (await searchParams).show;
  const filter: OwnerReviewFilter = ownerReviewFilters.find((f) => f === raw) ?? "unanswered";
  const locale = (await getLocale()) as Locale;
  const [nav, t, { items, counts }] = await Promise.all([
    getTranslations("Dashboard.nav"),
    getTranslations("Reviews"),
    getOwnerReviews(user.id, locale, filter),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title={nav("reviews")} subtitle={t("ownerSubtitle")} />
      <nav aria-label={t("filterLabel")} className="inline-flex flex-wrap gap-1 rounded-full border border-border bg-surface p-1">
        {ownerReviewFilters.map((f) => (
          <Link
            key={f}
            href={f === "unanswered" ? "/owner/reviews" : `/owner/reviews?show=${f}`}
            aria-current={f === filter ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              f === filter ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground",
            )}
          >
            {t(`ownerFilters.${f}`)} <span className="tabular-nums opacity-75">({counts[f]})</span>
          </Link>
        ))}
      </nav>
      <Panel>
        {items.length ? (
          <ul className="divide-y divide-border" data-testid="owner-reviews">
            {items.map((r) => (
              <li key={r.id} className="space-y-4 px-5 py-5">
                <Link href={`/stays/${r.slug}#reviews`} className="text-sm font-semibold hover:text-primary">
                  {r.propertyName}
                </Link>
                <ReviewView review={r} audience="host" pageLocale={locale} />
                <HostReviewActions
                  reviewId={r.id}
                  reply={r.ownerReply}
                  canReply={r.status === "published"}
                  canReport={r.status === "published" && !r.reportedAt}
                />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={MessageSquareText} title={t(`ownerEmpty.${filter}`)} />
        )}
      </Panel>
    </div>
  );
}
