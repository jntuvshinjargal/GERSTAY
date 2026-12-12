import { BedDouble, Building2, CalendarCheck, Clock, MessageSquareWarning, Undo2, Users, Wallet } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { RevenuePanel } from "@/components/dashboard/revenue-panel";
import { EmptyState, PageHeader, Panel, StatCard } from "@/components/dashboard/ui";
import { Link } from "@/i18n/navigation";
import { formatMnt, formatPercent } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getAdminOverview } from "@/server/queries/dashboard";
import { getPlatformKpis } from "@/server/queries/kpis";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.area");
  return { title: t("admin") };
}

export default async function AdminOverview() {
  await requireRole("admin");
  const [t, k, format, { counts, pendingHosts }, kpis] = await Promise.all([
    getTranslations("Dashboard.admin"),
    getTranslations("Kpi"),
    getFormatter(),
    getAdminOverview(),
    getPlatformKpis(),
  ]);
  const linkCard = "rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

  return (
    <div className="space-y-8">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("statTravellers")} value={counts.tourists} icon={Users} hint={t("statHosts", { count: counts.owners })} />
        <Link href="/admin/listings" className={linkCard}>
          <StatCard label={t("statPublished")} value={counts.published} icon={Building2} hint={t("statPendingListings", { count: counts.pendingListings })} />
        </Link>
        <StatCard label={t("statPendingHosts")} value={counts.pendingHosts} icon={Clock} />
        <StatCard label={t("statBookings")} value={counts.bookings} icon={CalendarCheck} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="platform-kpis">
        <StatCard label={k("gmv30d")} value={formatMnt(format, kpis.gmv30dMnt)} icon={Wallet} hint={k("bookings30d", { count: kpis.bookings30d })} />
        <StatCard
          label={k("refunds30d")}
          value={formatMnt(format, kpis.refunds30dMnt)}
          icon={Undo2}
          hint={kpis.manualRefunds > 0 ? k("manualRefunds", { count: kpis.manualRefunds }) : k("noManualRefunds")}
        />
        <StatCard
          label={k("occupancy")}
          value={kpis.occupancyNext30 != null ? formatPercent(format, kpis.occupancyNext30) : "–"}
          icon={BedDouble}
          hint={k("platformOccupancyHint")}
        />
        <Link href="/admin/reviews" className={linkCard} data-testid="review-queue-card">
          <StatCard
            label={k("reviewQueue")}
            value={kpis.reviewQueue}
            icon={MessageSquareWarning}
            hint={
              kpis.avgRating != null
                ? k("platformRating", { rating: format.number(kpis.avgRating, { maximumFractionDigits: 2, minimumFractionDigits: 1 }) })
                : undefined
            }
          />
        </Link>
      </div>
      <Panel title={k("platformRevenueTitle")}>
        <div className="p-5">
          <RevenuePanel months={kpis.months} />
        </div>
      </Panel>
      <Panel
        title={t("pendingHostsTitle")}
        action={
          <Link href="/admin/hosts" className="text-sm font-medium text-primary hover:underline">
            {t("hostsTitle")}
          </Link>
        }
      >
        {pendingHosts.length ? (
          <ul className="divide-y divide-border">
            {pendingHosts.map((h) => (
              <li key={h.userId} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{h.businessName}</p>
                  <p className="text-muted">
                    {h.name} · {h.email}
                  </p>
                </div>
                <p className="text-muted tabular-nums">{format.dateTime(new Date(h.createdAt), { dateStyle: "medium" })}</p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Clock} title={t("pendingHostsEmpty")} />
        )}
      </Panel>
    </div>
  );
}
