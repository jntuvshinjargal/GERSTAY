import { Luggage } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { TripList } from "@/components/dashboard/trip-list";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { requireRole } from "@/server/auth/session";
import { getTouristTrips } from "@/server/queries/dashboard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.nav");
  return { title: t("trips") };
}

export default async function TripsPage() {
  const user = await requireRole("tourist");
  const [nav, t, trips] = await Promise.all([
    getTranslations("Dashboard.nav"),
    getTranslations("Dashboard.tourist"),
    getTouristTrips(user.id, await getLocale()),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title={nav("trips")} subtitle={t("tripsSubtitle")} />
      <Panel>{trips.length ? <TripList trips={trips} /> : <EmptyState icon={Luggage} title={t("pastEmpty")} />}</Panel>
    </div>
  );
}
