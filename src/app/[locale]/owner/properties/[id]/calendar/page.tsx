import { BedDouble, ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { EmptyState, Panel } from "@/components/dashboard/ui";
import { AvailabilityCalendar } from "@/components/listing/availability-calendar";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { addMonths, isMonth, monthBounds, todayInMongolia } from "@/lib/listing/dates";
import { formatMnt } from "@/lib/format";
import { LIMITS } from "@/lib/listing/schemas";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/session";
import { getEditorListing, getListingRooms, getRoomCalendar } from "@/server/queries/listings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing.calendar");
  return { title: t("title") };
}

export default async function ListingCalendarPage({ params, searchParams }: PageProps<"/[locale]/owner/properties/[id]/calendar">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const user = await requireRole("owner");
  const locale = await getLocale();
  const listing = await getEditorListing(user, id, locale);
  if (!listing) notFound();
  const [t, format, rooms] = await Promise.all([
    getTranslations("Listing.calendar"),
    getFormatter(),
    getListingRooms(listing.id, locale),
  ]);
  const base = `/owner/properties/${listing.id}`;

  if (!rooms.length) {
    return (
      <Panel>
        <EmptyState
          icon={BedDouble}
          title={t("noRooms")}
          action={
            <Link href={`${base}/rooms`} className={buttonVariants({ variant: "accent" })}>
              {t("addRooms")}
            </Link>
          }
        />
      </Panel>
    );
  }

  const room = rooms.find((r) => r.id === query.room) ?? rooms.find((r) => r.isActive) ?? rooms[0]!;
  const today = todayInMongolia();
  const thisMonth = today.slice(0, 7);
  const lastMonth = addMonths(thisMonth, Math.floor(LIMITS.calendarHorizonDays / 30));
  const requested = isMonth(query.month) ? query.month : thisMonth;
  const month = requested < thisMonth ? thisMonth : requested > lastMonth ? lastMonth : requested;
  const { first, last } = monthBounds(month);
  const days = await getRoomCalendar(room.id, first, last);

  const href = (m: string) => `${base}/calendar?room=${room.id}&month=${m}`;
  const monthLabel = format.dateTime(new Date(`${first}T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  const monthName = (m: number) => format.dateTime(new Date(Date.UTC(2026, m - 1, 15)), { month: "long", timeZone: "UTC" });

  return (
    <Panel className="space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">{t("title")}</h2>
        <p className="mt-1 text-sm text-muted">{t("subtitle")}</p>
        {listing.seasonStartMonth != null && listing.seasonEndMonth != null && (
          <p className="mt-1 text-sm text-muted">
            {t("seasonNote", { start: monthName(listing.seasonStartMonth), end: monthName(listing.seasonEndMonth) })}
          </p>
        )}
      </div>

      {rooms.length > 1 && (
        <nav aria-label={t("room")}>
          <ul className="flex flex-wrap gap-2">
            {rooms.map((r) => (
              <li key={r.id}>
                <Link
                  href={`${base}/calendar?room=${r.id}&month=${month}`}
                  aria-current={r.id === room.id ? "true" : undefined}
                  className={cn(
                    "inline-flex rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                    r.id === room.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:bg-surface-muted",
                    !r.isActive && r.id !== room.id && "opacity-60",
                  )}
                >
                  {r.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold capitalize" aria-live="polite">
          {monthLabel}
        </h3>
        <div className="flex items-center gap-1">
          {month !== thisMonth && (
            <Link href={href(thisMonth)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              {t("thisMonth")}
            </Link>
          )}
          <MonthLink href={month > thisMonth ? href(addMonths(month, -1)) : null} label={t("prevMonth")}>
            <ChevronLeft />
          </MonthLink>
          <MonthLink href={month < lastMonth ? href(addMonths(month, 1)) : null} label={t("nextMonth")}>
            <ChevronRight />
          </MonthLink>
        </div>
      </div>

      <AvailabilityCalendar
        // Remount per room/month so a selection never leaks across views.
        key={`${room.id}-${month}`}
        propertyId={listing.id}
        room={{
          id: room.id,
          basePriceMnt: room.basePriceMnt,
          totalUnits: room.totalUnits,
          basePriceLabel: formatMnt(format, room.basePriceMnt),
        }}
        days={days.map((d) => {
          const price = d.priceMnt ?? room.basePriceMnt;
          return {
            ...d,
            label: format.dateTime(new Date(`${d.date}T00:00:00Z`), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }),
            priceLabel: formatMnt(format, price),
            compactPrice: format.number(price, { notation: "compact", maximumFractionDigits: 1 }),
          };
        })}
        weekdays={Array.from({ length: 7 }, (_, i) =>
          format.dateTime(new Date(Date.UTC(2024, 0, 1 + i)), { weekday: "short", timeZone: "UTC" }),
        )}
        today={today}
        season={{ start: listing.seasonStartMonth, end: listing.seasonEndMonth }}
      />
    </Panel>
  );
}

function MonthLink({ href, label, children }: { href: string | null; label: string; children: ReactNode }) {
  const cls = cn(buttonVariants({ variant: "outline", size: "icon" }), "size-9");
  return href ? (
    <Link href={href} aria-label={label} title={label} className={cls}>
      {children}
    </Link>
  ) : (
    <span aria-hidden className={cn(cls, "pointer-events-none opacity-40")}>
      {children}
    </span>
  );
}
