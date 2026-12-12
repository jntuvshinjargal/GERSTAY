import { CalendarDays, Clock, ShieldCheck, Users } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { refundQuote, type CancellationPolicy } from "@/lib/booking/policy";
import { formatMnt, formatStayRange } from "@/lib/format";

export type SummaryProps = {
  name: string;
  image?: string | null;
  roomName: string;
  units: number;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  totalMnt: number;
  policy: CancellationPolicy;
  checkInTime: string;
  checkOutTime: string;
  code?: string;
  /** Show what cancelling now would refund (review and checkout pages). */
  showPolicy?: boolean;
  now?: Date;
};

/** The stay, dates, price and cancellation terms. Formatting happens here, on the server. */
export async function BookingSummary(p: SummaryProps) {
  const [t, policyT, format] = await Promise.all([getTranslations("Booking"), getTranslations("Listing.policy"), getFormatter()]);
  const quote = refundQuote(p.policy, p.totalMnt, p.checkIn, p.checkInTime, p.now);
  const deadline = format.dateTime(new Date(quote.deadline), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ulaanbaatar",
  });

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-soft">
      {p.image && (
        // eslint-disable-next-line @next/next/no-img-element -- our own /media URLs, already sized WebP
        <img src={p.image} alt="" className="h-40 w-full object-cover" />
      )}
      <div className="space-y-4 p-5">
        <div>
          <p className="font-semibold">{p.name}</p>
          <p className="text-sm text-muted">{p.units > 1 ? `${p.roomName} × ${p.units}` : p.roomName}</p>
          {p.code && (
            <p className="mt-2 text-sm">
              <span className="text-muted">{t("code")}: </span>
              <span className="font-mono font-semibold tracking-wide" data-testid="booking-code">
                {p.code}
              </span>
            </p>
          )}
        </div>
        <ul className="space-y-2 text-sm">
          <li className="flex items-center gap-2">
            <CalendarDays aria-hidden className="size-4 text-primary" />
            <span>
              {formatStayRange(format, p.checkIn, p.checkOut)} · {t("nights", { count: p.nights })}
            </span>
          </li>
          <li className="flex items-center gap-2">
            <Users aria-hidden className="size-4 text-primary" />
            {t("guests", { count: p.guests })}
          </li>
          <li className="flex items-center gap-2">
            <Clock aria-hidden className="size-4 text-primary" />
            {t("times", { checkIn: p.checkInTime, checkOut: p.checkOutTime })}
          </li>
        </ul>
        <div className="border-t border-border pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-semibold">{t("total")}</span>
            <span className="text-xl font-bold tabular-nums" data-testid="booking-total">
              {formatMnt(format, p.totalMnt)}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            {t("avgNight", { amount: formatMnt(format, Math.round(p.totalMnt / p.nights)) })} · {t("totalNote")}
          </p>
        </div>
        {p.showPolicy && (
          <div className="flex gap-2 rounded-xl bg-surface-muted p-3 text-sm">
            <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-secondary" />
            <div>
              <p className="font-medium">
                {t("policyTitle")}: {policyT(`${p.policy}.title`)}
              </p>
              <p className="text-muted" data-testid="policy-line">
                {quote.percent === 100
                  ? t("freeUntil", { date: deadline })
                  : quote.percent > 0
                    ? t("partUntil", { percent: quote.percent, date: deadline })
                    : t("noRefundNow")}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
