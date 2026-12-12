import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Panel } from "@/components/dashboard/ui";
import { PhotoManager } from "@/components/listing/photo-manager";
import { requireRole } from "@/server/auth/session";
import { getEditorListing, getListingPhotos } from "@/server/queries/listings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing.tabs");
  return { title: t("photos") };
}

export default async function ListingPhotosPage({ params }: PageProps<"/[locale]/owner/properties/[id]/photos">) {
  const { id } = await params;
  const user = await requireRole("owner");
  const locale = await getLocale();
  const listing = await getEditorListing(user, id, locale);
  if (!listing) notFound();
  const [photos, t] = await Promise.all([getListingPhotos(listing.id), getTranslations("Listing")]);
  return (
    <Panel className="p-5 sm:p-6">
      <p className="mb-5 max-w-2xl text-sm text-muted">{t("photos.subtitle")}</p>
      <PhotoManager propertyId={listing.id} photos={photos} name={listing.displayName || t("noName")} />
    </Panel>
  );
}
