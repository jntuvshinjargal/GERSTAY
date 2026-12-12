import { ArrowLeft, CircleCheck, Circle, Clock } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ListingStatusBadge } from "@/components/dashboard/status-badge";
import { Panel } from "@/components/dashboard/ui";
import { EditorTabs, EditorTabsFallback } from "@/components/listing/editor-tabs";
import { StatusActions } from "@/components/listing/status-actions";
import { Link } from "@/i18n/navigation";
import { isAimagCode } from "@/lib/aimags";
import { requireRole } from "@/server/auth/session";
import { getEditorListing, getListingChecklist, type ChecklistKey } from "@/server/queries/listings";

const statusHint = {
  draft: "draftHint",
  pending_review: "pendingHint",
  published: "publishedHint",
  suspended: "suspendedHint",
} as const;

const checklistOrder: ChecklistKey[] = ["name", "summary", "location", "room", "photo"];

export default async function ListingEditorLayout({ children, params }: LayoutProps<"/[locale]/owner/properties/[id]">) {
  const { id } = await params;
  const user = await requireRole("owner");
  const locale = await getLocale();
  const listing = await getEditorListing(user, id, locale);
  if (!listing) notFound();
  const [t, types, aimags, checklist] = await Promise.all([
    getTranslations("Listing"),
    getTranslations("PropertyType"),
    getTranslations("Aimag"),
    getListingChecklist(id),
  ]);
  const showChecklist = listing.status === "draft";

  return (
    <div className="space-y-6">
      <Link href="/owner/properties" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground">
        <ArrowLeft aria-hidden className="size-4" />
        {t("back")}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{listing.displayName || t("noName")}</h1>
            <ListingStatusBadge status={listing.status} />
          </div>
          <p className="mt-1.5 text-sm text-muted">
            {types(listing.type)}
            {listing.aimag && <> · {isAimagCode(listing.aimag) ? aimags(listing.aimag) : listing.aimag}</>}
            {user.role === "admin" && listing.ownerId !== user.id && <> · {listing.ownerName}</>}
          </p>
          <p className="mt-1 text-sm text-muted">{t(`status.${statusHint[listing.status]}`)}</p>
        </div>
        <StatusActions propertyId={listing.id} slug={listing.slug} status={listing.status} canSubmit={checklist.complete} />
      </header>

      {showChecklist && !listing.ownerVerified && (
        <p role="status" className="flex items-start gap-2.5 rounded-2xl border border-warm/40 bg-warm/10 p-4 text-sm">
          <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-warm" />
          {t("status.hostPending")}
        </p>
      )}

      <Suspense fallback={<EditorTabsFallback propertyId={listing.id} />}>
        <EditorTabs propertyId={listing.id} />
      </Suspense>

      <div className={showChecklist ? "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_260px]" : undefined}>
        <div className="min-w-0">{children}</div>
        {showChecklist && (
          <Panel title={t("checklist.title")} className="xl:sticky xl:top-24">
            <ul className="space-y-2.5 px-5 py-4 text-sm">
              {checklistOrder.map((key) => (
                <li key={key} className="flex items-start gap-2.5">
                  {checklist.items[key] ? (
                    <CircleCheck aria-hidden className="mt-px size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Circle aria-hidden className="mt-px size-4 shrink-0 text-muted/60" />
                  )}
                  <span className={checklist.items[key] ? "text-foreground" : "text-muted"}>
                    {t(`checklist.${key}`)}
                    <span className="sr-only"> ({checklist.items[key] ? t("checklist.done") : t("checklist.todo")})</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="border-t border-border px-5 py-3.5 text-xs text-muted">
              {checklist.complete ? t("checklist.complete") : t("checklist.languagesTip")}
            </p>
          </Panel>
        )}
      </div>
    </div>
  );
}
