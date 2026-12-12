import { Building2, CalendarDays, Images, Pencil, Plus, BedDouble } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ListingStatusBadge } from "@/components/dashboard/status-badge";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { PropertyCover } from "@/components/property/cover";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { isAimagCode } from "@/lib/aimags";
import { formatMnt } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getOwnerListingCards } from "@/server/queries/listings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing");
  return { title: t("listTitle") };
}

export default async function OwnerListingsPage() {
  const user = await requireRole("owner");
  const locale = await getLocale();
  const [t, types, aimags, format, listings] = await Promise.all([
    getTranslations("Listing"),
    getTranslations("PropertyType"),
    getTranslations("Aimag"),
    getFormatter(),
    getOwnerListingCards(user.id, locale),
  ]);

  const newListing = (
    <Link href="/owner/properties/new" className={buttonVariants({ variant: "accent" })}>
      <Plus aria-hidden />
      {t("newListing")}
    </Link>
  );

  return (
    <div className="space-y-8">
      <PageHeader title={t("listTitle")} subtitle={t("listSubtitle")} action={listings.length ? newListing : undefined} />
      {listings.length ? (
        <ul className="grid gap-5 md:grid-cols-2">
          {listings.map((l) => {
            const name = l.name || t("noName");
            return (
              <li key={l.id} className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-soft">
                <PropertyCover type={l.type} url={l.coverUrl} alt="" sizes="(min-width: 768px) 40vw, 100vw" className="aspect-[16/7]">
                  <span className="absolute left-3 top-3 rounded-full bg-surface/95 shadow-soft backdrop-blur">
                    <ListingStatusBadge status={l.status} />
                  </span>
                </PropertyCover>
                <div className="flex flex-1 flex-col gap-3 p-5">
                  <div>
                    <h2 className="font-semibold leading-snug">
                      <Link href={`/owner/properties/${l.id}`} className="hover:text-primary">
                        {name}
                      </Link>
                    </h2>
                    <p className="mt-0.5 text-sm text-muted">
                      {types(l.type)}
                      {l.aimag && <> · {isAimagCode(l.aimag) ? aimags(l.aimag) : l.aimag}</>}
                    </p>
                  </div>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                    <li className="inline-flex items-center gap-1.5">
                      <Images aria-hidden className="size-4" />
                      {t("photosCount", { count: l.photos })}
                    </li>
                    <li className="inline-flex items-center gap-1.5">
                      <BedDouble aria-hidden className="size-4" />
                      {t("roomsCount", { count: l.rooms })}
                    </li>
                    {l.minPriceMnt != null && <li>{t("from", { price: formatMnt(format, l.minPriceMnt) })}</li>}
                  </ul>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="sr-only">{t("languages")}:</span>
                    {(["en", "mn", "zh"] as const).map((code) => {
                      const has = l.locales?.includes(code);
                      return (
                        <span
                          key={code}
                          className={
                            has
                              ? "rounded-md bg-primary/12 px-1.5 py-0.5 text-xs font-semibold uppercase text-primary"
                              : "rounded-md border border-dashed border-border px-1.5 py-0.5 text-xs font-semibold uppercase text-muted/70"
                          }
                        >
                          {code}
                          <span className="sr-only"> ({has ? t("content.complete") : t("content.missing")})</span>
                        </span>
                      );
                    })}
                    <span className="ml-auto text-xs text-muted">
                      {t("updated", { date: format.dateTime(new Date(l.updatedAt), { dateStyle: "medium" }) })}
                    </span>
                  </div>
                  <div className="mt-auto flex flex-wrap gap-2 pt-1">
                    <Link href={`/owner/properties/${l.id}`} className={buttonVariants({ variant: "primary", size: "sm" })}>
                      <Pencil aria-hidden />
                      {t("edit")}
                    </Link>
                    <Link href={`/owner/properties/${l.id}/calendar`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      <CalendarDays aria-hidden />
                      {t("calendar.title")}
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Panel>
          <EmptyState icon={Building2} title={t("emptyTitle")} body={t("emptyBody")} action={newListing} />
        </Panel>
      )}
    </div>
  );
}
