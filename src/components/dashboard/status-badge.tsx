import { useTranslations } from "next-intl";
import type { BookingStatus, OwnerListing } from "@/server/queries/dashboard";
import { Badge } from "./ui";

const bookingTone: Record<BookingStatus, Parameters<typeof Badge>[0]["tone"]> = {
  pending_payment: "warn",
  confirmed: "success",
  completed: "secondary",
  cancelled: "muted",
  expired: "muted",
  no_show: "danger",
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const t = useTranslations("Dashboard.bookingStatus");
  return <Badge tone={bookingTone[status]}>{t(status)}</Badge>;
}

const listingTone: Record<OwnerListing["status"], Parameters<typeof Badge>[0]["tone"]> = {
  draft: "muted",
  pending_review: "warn",
  published: "success",
  suspended: "danger",
};

export function ListingStatusBadge({ status }: { status: OwnerListing["status"] }) {
  const t = useTranslations("Dashboard.listingStatus");
  return <Badge tone={listingTone[status]}>{t(status)}</Badge>;
}
