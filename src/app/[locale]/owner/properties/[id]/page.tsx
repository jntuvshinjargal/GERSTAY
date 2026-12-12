import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Panel } from "@/components/dashboard/ui";
import { DetailsForm } from "@/components/listing/details-form";
import { requireRole } from "@/server/auth/session";
import { getAimagOptions, getMonthNames } from "@/server/queries/format";
import { getAmenities, getEditorListing } from "@/server/queries/listings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing.tabs");
  return { title: t("details") };
}

export default async function ListingDetailsPage({ params }: PageProps<"/[locale]/owner/properties/[id]">) {
  const { id } = await params;
  const user = await requireRole("owner");
  const locale = await getLocale();
  const [listing, amenities, monthNames, aimagOptions] = await Promise.all([
    getEditorListing(user, id, locale),
    getAmenities(locale),
    getMonthNames(),
    getAimagOptions(),
  ]);
  if (!listing) notFound();
  return (
    <Panel className="p-5 sm:p-6">
      <DetailsForm listing={listing} amenities={amenities} monthNames={monthNames} aimagOptions={aimagOptions} />
    </Panel>
  );
}
