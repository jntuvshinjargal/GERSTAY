import { BadgeCheck, BedDouble, Building2, CalendarClock, Clock, Plus, Star, Wallet } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { RevenuePanel } from "@/components/dashboard/revenue-panel";
import { BookingStatusBadge, ListingStatusBadge } from "@/components/dashboard/status-badge";
import { Badge, EmptyState, PageHeader, Panel, StatCard } from "@/components/dashboard/ui";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { isAimagCode } from "@/lib/aimags";
import { formatMnt, formatPercent, formatStayRange } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getOwnerListings, getOwnerProfile, getOwnerRecentBookings } from "@/server/queries/dashboard";
import { getOwnerPerformance } from "@/server/queries/kpis";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.area");
  return { title: t("owner") };
}

export default async function OwnerOverview() {
  const user = await requireRole("owner");
  const locale = await getLocale();
  const [t, k, types, aimags, format, profile, listings, kpis, bookings] = await Promise.all([
    getTranslations("Dashboard.owner"),
    getTranslations("Kpi"),
    getTranslations("PropertyType"),
    getTranslations("Aimag"),
    getFormatter(),
    getOwnerProfile(user.id),
    getOwnerListings(user.id, locale),
    getOwnerPerformance(user.id),
    getOwnerRecentBookings(user.id, locale),
  ]);

  const pct = (share: number | null) => (share != null ? formatPercent(format, share) : "–");

  const addListing = (
    <Link href="/owner/properties/new" className={buttonVariants({ variant: "accent" })}>
      <Plus aria-hidden />
      {t("addListing")}
    </Link>
  );

  return (
    <div className="space-y-8">
      <PageHeader title={profile?.businessName ?? user.name} subtitle={t("subtitle")} action={addListing} />

      {profile?.verificationStatus === "pending" && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-warm/40 bg-warm/10 p-4 text-sm">
          <Clock aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-warm" />
          <div>
            <p className="font-semibold">{t("pendingTitle")}</p>
            <p className="mt-0.5 text-muted">{t("pendingBody")}</p>
          </div>
        </div>
      )}
      {profile?.verificationStatus === "verified" && (
        <p className="inline-flex items-center gap-1.5 text-sm text-muted">
          <BadgeCheck aria-hidden className="size-4 text-primary" />
          {t("verified")}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="owner-kpis">
        <StatCard label={t("statArrivals")} value={kpis.upcomingArrivals} icon={CalendarClock} hint={t("next30Days")} />
        <StatCard
          label={t("statRevenue")}
          value={formatMnt(format, kpis.revenue12mMnt)}
          icon={Wallet}
          hint={t("statRevenueHint", { count: kpis.bookings12m })}
        />
        <StatCard
          label={k("occupancy")}
          value={pct(kpis.occupancyNext30)}
          icon={BedDouble}
          hint={k("occupancyHint", { last: pct(kpis.occupancyLast30) })}
        />
        <StatCard
          label={t("statRating")}
          value={kpis.avgRating != null ? format.number(kpis.avgRating, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) : "–"}
          icon={Star}
          hint={kpis.replyRate != null ? k("replyRateHint", { rate: pct(kpis.replyRate) }) : undefined}
        />
      </div>

      <Panel title={k("performanceTitle")}>
        <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <RevenuePanel months={kpis.months} />
          <dl className="grid content-start gap-4 text-sm sm:grid-cols-2 lg:grid-cols-1" data-testid="owner-kpi-details">
            <Detail label={k("adr")} value={kpis.adrMnt != null ? formatMnt(format, kpis.adrMnt) : "–"} hint={k("adrHint")} />
            <Detail label={k("bookedAhead")} value={formatMnt(format, kpis.bookedAheadMnt)} hint={k("bookedAheadHint")} />
            <Detail label={k("cancellationRate")} value={pct(kpis.cancellationRate)} hint={k("cancellationHint")} />
            <Detail
              label={k("replyRate")}
              value={pct(kpis.replyRate)}
              hint={
                kpis.unanswered > 0 ? (
                  <Link href="/owner/reviews" className="font-medium text-primary hover:underline">
                    {k("unanswered", { count: kpis.unanswered })}
                  </Link>
                ) : (
                  k("allAnswered")
                )
              }
            />
          </dl>
        </div>
      </Panel>

      <Panel title={t("listingsTitle")}>
        {listings.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted">
                <tr className="border-b border-border">
                  <th scope="col" className="px-5 py-3 font-medium">{t("colName")}</th>
                  <th scope="col" className="px-5 py-3 font-medium">{t("colStatus")}</th>
                  <th scope="col" className="px-5 py-3 font-medium">{t("colUnits")}</th>
                  <th scope="col" className="px-5 py-3 font-medium">{t("colRating")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {listings.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-3.5">
                      <Link href={`/owner/properties/${l.id}`} className="font-medium hover:text-primary">
                        {l.name}
                      </Link>
                      <p className="text-xs text-muted">
                        {types(l.type)}
                        {l.aimag && <> · {isAimagCode(l.aimag) ? aimags(l.aimag) : l.aimag}</>}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <ListingStatusBadge status={l.status} />
                    </td>
                    <td className="px-5 py-3.5 tabular-nums">{t("units", { units: l.units, rooms: l.roomTypes })}</td>
                    <td className="px-5 py-3.5 tabular-nums">
                      {l.avgRating != null ? (
                        <span className="inline-flex items-center gap-1">
                          <Star aria-hidden className="size-3.5 fill-warm text-warm" />
                          {format.number(l.avgRating, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}
                          <span className="text-muted">({l.reviewCount})</span>
                        </span>
                      ) : (
                        <Badge>{t("noReviews")}</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Building2} title={t("listingsEmpty")} body={t("listingsEmptyBody")} action={addListing} />
        )}
      </Panel>

      <Panel
        title={t("bookingsTitle")}
        action={
          <Link href="/owner/bookings" className="text-sm font-medium text-primary hover:underline">
            {t("viewAllBookings")}
          </Link>
        }
      >
        {bookings.length ? (
          <ul className="divide-y divide-border">
            {bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3.5 text-sm">
                <div className="min-w-0 flex-1">
                  <Link href={`/owner/bookings/${b.code}`} className="font-medium hover:text-primary">
                    {b.guestName}
                  </Link>
                  <p className="text-muted">{b.propertyName}</p>
                </div>
                <p className="tabular-nums">{formatStayRange(format, b.checkIn, b.checkOut)}</p>
                <p className="w-28 text-right font-semibold tabular-nums">{formatMnt(format, b.totalMnt)}</p>
                <BookingStatusBadge status={b.status} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={CalendarClock} title={t("bookingsEmpty")} />
        )}
      </Panel>
    </div>
  );
}

function Detail({ label, value, hint }: { label: string; value: string; hint: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
      <dd className="text-xs text-muted">{hint}</dd>
    </div>
  );
}
