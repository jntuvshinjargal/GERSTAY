import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Panel } from "@/components/dashboard/ui";
import { RoomManager } from "@/components/listing/room-manager";
import { formatMnt } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getEditableProperty, getListingRooms } from "@/server/queries/listings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing.tabs");
  return { title: t("rooms") };
}

export default async function ListingRoomsPage({ params }: PageProps<"/[locale]/owner/properties/[id]/rooms">) {
  const { id } = await params;
  const user = await requireRole("owner");
  const property = await getEditableProperty(user, id);
  if (!property) notFound();
  const [rooms, format] = await Promise.all([getListingRooms(property.id, await getLocale()), getFormatter()]);
  return (
    <Panel className="p-5 sm:p-6">
      <RoomManager propertyId={property.id} rooms={rooms.map((r) => ({ ...r, priceLabel: formatMnt(format, r.basePriceMnt) }))} />
    </Panel>
  );
}
