import { Heart } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { StayCard } from "@/components/property/stay-card";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/server/auth/session";
import { getFavoriteStays } from "@/server/queries/dashboard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.nav");
  return { title: t("favorites") };
}

export default async function FavoritesPage() {
  const user = await requireRole("tourist");
  const [nav, t, stays] = await Promise.all([
    getTranslations("Dashboard.nav"),
    getTranslations("Dashboard.tourist"),
    getFavoriteStays(user.id, await getLocale()),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title={nav("favorites")} subtitle={t("favoritesSubtitle")} />
      {stays.length ? (
        <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {stays.map((stay) => (
            <li key={stay.id}>
              <StayCard stay={stay} />
            </li>
          ))}
        </ul>
      ) : (
        <Panel>
          <EmptyState
            icon={Heart}
            title={t("favoritesEmpty")}
            body={t("favoritesEmptyBody")}
            action={
              <Link href="/" className={buttonVariants({ variant: "outline", size: "sm" })}>
                {t("browseStays")}
              </Link>
            }
          />
        </Panel>
      )}
    </div>
  );
}
