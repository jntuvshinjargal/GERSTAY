import { CalendarCheck2 } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { BookingStatusBadge } from "@/components/dashboard/status-badge";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatMnt, formatStayRange } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/session";
import { getOwnerBookings, ownerBookingTabs, type OwnerBookingTab } from "@/server/queries/dashboard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.nav");
  return { title: t("bookings") };
}

export default async function OwnerBookingsPage({ searchParams }: PageProps<"/[locale]/owner/bookings">) {
  const user = await requireRole("owner");
  const raw = (await searchParams).tab;
  const tab: OwnerBookingTab = ownerBookingTabs.find((x) => x === raw) ?? "upcoming";
  const locale = (await getLocale()) as Locale;
  const [nav, t, bt, format, rows] = await Promise.all([
    getTranslations("Dashboard.nav"),
    getTranslations("Dashboard.ownerBookings"),
    getTranslations("Booking"),
    getFormatter(),
    getOwnerBookings(user.id, locale, tab),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title={nav("bookings")} subtitle={t("subtitle")} />
      <nav aria-label={t("tabsLabel")} className="flex gap-1 rounded-full border border-border bg-surface p-1 text-sm w-fit">
        {ownerBookingTabs.map((key) => (
          <Link
            key={key}
            href={key === "upcoming" ? "/owner/bookings" : `/owner/bookings?tab=${key}`}
            aria-current={key === tab ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-1.5 font-medium",
              key === tab ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground",
            )}
          >
            {t(`tabs.${key}`)}
          </Link>
        ))}
      </nav>
      <Panel>
        {rows.length ? (
          <ul className="divide-y divide-border" data-testid="owner-bookings">
            {rows.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <Link href={`/owner/bookings/${b.code}`} className="font-semibold hover:text-primary">
                    {b.guestName}
                  </Link>
                  <p className="mt-0.5 text-sm text-muted">
                    {b.propertyName} · {b.units > 1 ? `${b.roomName} × ${b.units}` : b.roomName}
                  </p>
                </div>
                <div className="text-sm">
                  <p className="font-medium tabular-nums">{formatStayRange(format, b.checkIn, b.checkOut)}</p>
                  <p className="text-muted">
                    {bt("guests", { count: b.guests })} · {b.code}
                  </p>
                </div>
                <div className="flex min-w-32 flex-col items-end gap-1.5">
                  <span className="text-sm font-semibold tabular-nums">{formatMnt(format, b.totalMnt)}</span>
                  <BookingStatusBadge status={b.status} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={CalendarCheck2} title={t(`empty.${tab}`)} />
        )}
      </Panel>
    </div>
  );
}
