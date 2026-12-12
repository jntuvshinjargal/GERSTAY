import { Building2, CalendarCheck, Clock, Users } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, Panel, StatCard } from "@/components/dashboard/ui";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/server/auth/session";
import { getAdminOverview } from "@/server/queries/dashboard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.area");
  return { title: t("admin") };
}

export default async function AdminOverview() {
  await requireRole("admin");
  const [t, format, { counts, pendingHosts }] = await Promise.all([
    getTranslations("Dashboard.admin"),
    getFormatter(),
    getAdminOverview(),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("statTravellers")} value={counts.tourists} icon={Users} hint={t("statHosts", { count: counts.owners })} />
        <Link href="/admin/listings" className="rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
          <StatCard label={t("statPublished")} value={counts.published} icon={Building2} hint={t("statPendingListings", { count: counts.pendingListings })} />
        </Link>
        <StatCard label={t("statPendingHosts")} value={counts.pendingHosts} icon={Clock} />
        <StatCard label={t("statBookings")} value={counts.bookings} icon={CalendarCheck} />
      </div>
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
