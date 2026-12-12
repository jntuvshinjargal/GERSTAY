import { CalendarCheck, Compass, Heart, Luggage, Star } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { TripList } from "@/components/dashboard/trip-list";
import { EmptyState, PageHeader, Panel, StatCard } from "@/components/dashboard/ui";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/server/auth/session";
import { getTouristStats, getTouristTrips } from "@/server/queries/dashboard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.area");
  return { title: t("tourist") };
}

export default async function TouristOverview() {
  const user = await requireRole("tourist");
  const locale = await getLocale();
  const [t, trips, stats] = await Promise.all([
    getTranslations("Dashboard.tourist"),
    getTouristTrips(user.id, locale),
    getTouristStats(user.id),
  ]);
  const upcoming = trips.filter((trip) => trip.upcoming);
  const past = trips.filter((trip) => !trip.upcoming && trip.status === "completed");

  return (
    <div className="space-y-8">
      <PageHeader
        title={t("greeting", { name: user.name.split(" ")[0] ?? user.name })}
        subtitle={t("subtitle")}
        action={
          <Link href="/search" className={buttonVariants({ variant: "accent" })}>
            <Compass aria-hidden />
            {t("findStay")}
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("statUpcoming")} value={upcoming.length} icon={CalendarCheck} />
        <StatCard label={t("statCompleted")} value={past.length} icon={Luggage} />
        <StatCard label={t("statReviews")} value={stats.reviews} icon={Star} />
        <StatCard label={t("statSaved")} value={stats.favorites} icon={Heart} />
      </div>

      <Panel title={t("upcomingTitle")}>
        {upcoming.length ? (
          <TripList trips={upcoming} />
        ) : (
          <EmptyState
            icon={CalendarCheck}
            title={t("upcomingEmpty")}
            body={t("upcomingEmptyBody")}
            action={
              <Link href="/explore" className={buttonVariants({ variant: "outline", size: "sm" })}>
                {t("exploreNearby")}
              </Link>
            }
          />
        )}
      </Panel>

      <Panel
        title={t("pastTitle")}
        action={
          past.length > 3 ? (
            <Link href="/tourist/trips" className="text-sm font-medium text-primary hover:underline">
              {t("viewAllTrips")}
            </Link>
          ) : undefined
        }
      >
        {past.length ? (
          <TripList trips={past.slice(0, 3)} />
        ) : (
          <EmptyState icon={Luggage} title={t("pastEmpty")} />
        )}
      </Panel>
    </div>
  );
}
