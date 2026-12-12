import { Building2, CalendarDays, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ListingStatusBadge } from "@/components/dashboard/status-badge";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/server/auth/session";
import { getOwnerListingCards } from "@/server/queries/listings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing.calendar");
  return { title: t("title") };
}

/** Entry point from the sidebar: pick which listing's calendar to open. */
export default async function OwnerCalendarPage() {
  const user = await requireRole("owner");
  const locale = await getLocale();
  const [t, listings] = await Promise.all([getTranslations("Listing"), getOwnerListingCards(user.id, locale)]);
  return (
    <div className="space-y-8">
      <PageHeader title={t("calendar.title")} subtitle={t("calendar.pickBody")} />
      <Panel>
        {listings.length ? (
          <ul className="divide-y divide-border">
            {listings.map((l) => (
              <li key={l.id}>
                <Link
                  href={`/owner/properties/${l.id}/calendar`}
                  className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-surface-muted"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <CalendarDays aria-hidden className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{l.name || t("noName")}</span>
                    <span className="text-sm text-muted">{t("roomsCount", { count: l.rooms })}</span>
                  </span>
                  <ListingStatusBadge status={l.status} />
                  <ChevronRight aria-hidden className="size-4 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={Building2}
            title={t("emptyTitle")}
            body={t("emptyBody")}
            action={
              <Link href="/owner/properties/new" className={buttonVariants({ variant: "accent" })}>
                {t("newListing")}
              </Link>
            }
          />
        )}
      </Panel>
    </div>
  );
}
