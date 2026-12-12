import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Panel } from "@/components/dashboard/ui";
import { ContentEditor } from "@/components/listing/content-editor";
import { requireRole } from "@/server/auth/session";
import { getEditorListing } from "@/server/queries/listings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing.tabs");
  return { title: t("content") };
}

export default async function ListingContentPage({ params }: PageProps<"/[locale]/owner/properties/[id]/content">) {
  const { id } = await params;
  const user = await requireRole("owner");
  const locale = await getLocale();
  const [listing, t] = await Promise.all([getEditorListing(user, id, locale), getTranslations("Listing.content")]);
  if (!listing) notFound();
  return (
    <Panel className="p-5 sm:p-6">
      <p className="mb-5 max-w-2xl text-sm text-muted">{t("subtitle")}</p>
      <ContentEditor propertyId={listing.id} translations={listing.translations} initialLocale={locale} />
    </Panel>
  );
}
