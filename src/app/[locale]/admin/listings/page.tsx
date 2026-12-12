import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ActionButtons, type ActionButton } from "@/components/dashboard/action-buttons";
import { ListingStatusBadge } from "@/components/dashboard/status-badge";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { PropertyCover } from "@/components/property/cover";
import { Link } from "@/i18n/navigation";
import { isAimagCode } from "@/lib/aimags";
import { listingStatuses, type ListingStatus } from "@/lib/listing/schemas";
import { cn } from "@/lib/utils";
import { approveListing, reinstateListing, rejectListing, suspendListing } from "@/server/actions/admin";
import { requireRole } from "@/server/auth/session";
import { getAdminListings } from "@/server/queries/listings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.admin");
  return { title: t("listingsTitle") };
}

const filters = ["pending_review", "published", "suspended", "draft", "all"] as const;

export default async function AdminListingsPage({ searchParams }: PageProps<"/[locale]/admin/listings">) {
  await requireRole("admin");
  const { status: raw } = await searchParams;
  const status: ListingStatus | "all" =
    raw === "all" || listingStatuses.includes(raw as ListingStatus) ? (raw as ListingStatus | "all") : "pending_review";
  const locale = await getLocale();
  const [t, statusT, types, aimags, format, listings] = await Promise.all([
    getTranslations("Dashboard.admin"),
    getTranslations("Dashboard.listingStatus"),
    getTranslations("PropertyType"),
    getTranslations("Aimag"),
    getFormatter(),
    getAdminListings(locale, status),
  ]);

  const buttonsFor = (l: (typeof listings)[number]): ActionButton[] => {
    switch (l.status) {
      case "pending_review":
        return [
          { key: "approve", label: t("approve"), tone: "primary", disabled: !l.hostVerified, action: approveListing.bind(null, l.id) },
          { key: "reject", label: t("reject"), tone: "neutral", action: rejectListing.bind(null, l.id) },
        ];
      case "published":
        return [{ key: "suspend", label: t("suspend"), tone: "danger", confirm: t("suspendConfirm"), action: suspendListing.bind(null, l.id) }];
      case "suspended":
        return [{ key: "reinstate", label: t("reinstate"), tone: "neutral", action: reinstateListing.bind(null, l.id) }];
      default:
        return [];
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("listingsTitle")} subtitle={t("listingsSubtitle")} />
      <nav aria-label={t("filter")}>
        <ul className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <li key={f}>
              <Link
                href={`/admin/listings?status=${f}`}
                aria-current={f === status ? "page" : undefined}
                className={cn(
                  "inline-flex rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                  f === status ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:bg-surface-muted",
                )}
              >
                {f === "all" ? t("filterAll") : statusT(f)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Panel>
        {listings.length ? (
          <ul className="divide-y divide-border">
            {listings.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <PropertyCover type={l.type} url={l.coverUrl} alt="" sizes="96px" className="aspect-[4/3] w-24 shrink-0 rounded-xl" iconClassName="bottom-1 right-1 size-10" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/owner/properties/${l.id}`} className="font-medium hover:text-primary">
                      {l.name || "—"}
                    </Link>
                    <ListingStatusBadge status={l.status} />
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    {types(l.type)}
                    {l.aimag && <> · {isAimagCode(l.aimag) ? aimags(l.aimag) : l.aimag}</>} · {t("roomsPhotos", { rooms: l.rooms, photos: l.photos })}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted">
                    {l.hostName}
                    {!l.hostVerified && <Badge tone="warn">{t("hostUnverified")}</Badge>}
                    <span className="text-xs">· {format.dateTime(new Date(l.updatedAt), { dateStyle: "medium" })}</span>
                  </p>
                </div>
                <ActionButtons buttons={buttonsFor(l)} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Building2} title={t("listingsEmpty")} />
        )}
      </Panel>
    </div>
  );
}
