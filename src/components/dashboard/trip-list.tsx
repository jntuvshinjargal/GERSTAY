import { Star } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { isAimagCode } from "@/lib/aimags";
import { formatMnt, formatStayRange } from "@/lib/format";
import type { Trip } from "@/server/queries/dashboard";
import { BookingStatusBadge } from "./status-badge";

export function TripList({ trips }: { trips: Trip[] }) {
  const t = useTranslations("Dashboard.tourist");
  const types = useTranslations("PropertyType");
  const aimags = useTranslations("Aimag");
  const format = useFormatter();

  return (
    <ul className="divide-y divide-border">
      {trips.map((trip) => (
        <li key={trip.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
          <div className="min-w-0 flex-1">
            <Link href={`/tourist/trips/${trip.code}`} className="font-semibold hover:text-primary">
              {trip.name}
            </Link>
            <p className="mt-0.5 text-sm text-muted">
              {types(trip.type)}
              {trip.aimag && <> · {isAimagCode(trip.aimag) ? aimags(trip.aimag) : trip.aimag}</>}
            </p>
          </div>
          <div className="text-sm">
            <p className="font-medium tabular-nums">{formatStayRange(format, trip.checkIn, trip.checkOut)}</p>
            <p className="text-muted">
              {t("guests", { count: trip.guests })} · {trip.code}
            </p>
          </div>
          <div className="flex min-w-36 flex-col items-end gap-1.5">
            <span className="text-sm font-semibold tabular-nums">{formatMnt(format, trip.totalMnt)}</span>
            <div className="flex items-center gap-2">
              {trip.canReview && (
                <Link href={`/tourist/trips/${trip.code}#review`} className="text-xs font-medium text-primary hover:underline">
                  {t("leaveReview")}
                </Link>
              )}
              {trip.reviewed && (
                <span className="inline-flex items-center gap-1 text-xs text-muted">
                  <Star aria-hidden className="size-3.5 fill-warm text-warm" />
                  {t("reviewed")}
                </span>
              )}
              <BookingStatusBadge status={trip.status} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
