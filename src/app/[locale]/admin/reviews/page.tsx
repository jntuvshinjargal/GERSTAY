import { MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { ModerationActions } from "@/components/reviews/moderation-actions";
import { ReviewView } from "@/components/reviews/review-view";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/session";
import { ADMIN_PAGE_SIZE, adminReviewFilters, getAdminReviews, type AdminReviewFilter } from "@/server/queries/reviews";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.nav");
  return { title: t("reviews") };
}

export default async function AdminReviewsPage({ searchParams }: PageProps<"/[locale]/admin/reviews">) {
  await requireRole("admin");
  const params = await searchParams;
  const filter: AdminReviewFilter = adminReviewFilters.find((f) => f === params.show) ?? "queue";
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const locale = (await getLocale()) as Locale;
  const [nav, t, { items, counts }] = await Promise.all([
    getTranslations("Dashboard.nav"),
    getTranslations("Reviews"),
    getAdminReviews(locale, filter, page),
  ]);
  const pages = Math.max(1, Math.ceil(counts[filter] / ADMIN_PAGE_SIZE));
  const href = (f: AdminReviewFilter, p = 1) => {
    const q = new URLSearchParams();
    if (f !== "queue") q.set("show", f);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/admin/reviews?${s}` : "/admin/reviews";
  };

  return (
    <div className="space-y-6">
      <PageHeader title={nav("reviews")} subtitle={t("adminSubtitle")} />
      <nav aria-label={t("filterLabel")} className="inline-flex flex-wrap gap-1 rounded-full border border-border bg-surface p-1">
        {adminReviewFilters.map((f) => (
          <Link
            key={f}
            href={href(f)}
            aria-current={f === filter ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              f === filter ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground",
            )}
          >
            {t(`adminFilters.${f}`)} <span className="tabular-nums opacity-75">({counts[f]})</span>
          </Link>
        ))}
      </nav>
      <Panel>
        {items.length ? (
          <ul className="divide-y divide-border" data-testid="admin-reviews">
            {items.map((r) => (
              <li key={r.id} className="space-y-4 px-5 py-5">
                <p className="text-sm">
                  <Link href={`/stays/${r.slug}`} className="font-semibold hover:text-primary">
                    {r.propertyName}
                  </Link>
                  <span className="text-muted"> · {t("hostedBy", { name: r.ownerName })}</span>
                </p>
                <ReviewView review={r} audience="admin" pageLocale={locale} />
                <ModerationActions
                  reviewId={r.id}
                  status={r.status}
                  reported={r.reportedAt != null}
                  hasReply={r.ownerReply != null}
                />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={MessageSquareText} title={t(`adminEmpty.${filter}`)} />
        )}
      </Panel>
      {pages > 1 && (
        <nav aria-label={t("pagesLabel")} className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={href(filter, page - 1)} className="font-medium text-primary hover:underline">
              {t("prevPage")}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted tabular-nums">{t("pageOf", { page, pages })}</span>
          {page < pages ? (
            <Link href={href(filter, page + 1)} className="font-medium text-primary hover:underline">
              {t("nextPage")}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
