import { getFormatter, getTranslations } from "next-intl/server";
import { isAimagCode } from "@/lib/aimags";
import { formatMnt, formatStayRange } from "@/lib/format";
import type { BookingDetail } from "@/server/queries/bookings";

/** Definition list of a booking's facts. `audience` decides whose contact details show. */
export async function BookingFacts({ booking: b, audience }: { booking: BookingDetail; audience: "guest" | "host" }) {
  const [t, aimags, format] = await Promise.all([getTranslations("Booking"), getTranslations("Aimag"), getFormatter()]);
  const money = (n: number) => formatMnt(format, n);
  const when = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ulaanbaatar" });
  const place = [b.addressLine, b.soum, b.aimag && isAimagCode(b.aimag) ? aimags(b.aimag) : b.aimag].filter(Boolean).join(", ");

  const rows: [string, string][] = [
    [t("dates"), `${formatStayRange(format, b.checkIn, b.checkOut)} · ${t("nights", { count: b.nights })}`],
    [t("room"), b.units > 1 ? `${b.roomName} × ${b.units}` : b.roomName],
    [t("guestsLabel"), t("guests", { count: b.guests })],
    [t("timesLabel"), t("times", { checkIn: b.checkInTime, checkOut: b.checkOutTime })],
  ];
  if (audience === "guest" && place) rows.push([t("address"), place]);
  if (audience === "host") {
    rows.unshift([t("guestName"), b.contact?.name || b.touristName]);
    rows.push([t("contact"), [b.contact?.email || b.touristEmail, b.contact?.phone].filter(Boolean).join(" · ")]);
  }
  if (b.specialRequests) rows.push([t("requestsLabel"), b.specialRequests]);
  rows.push([t("total"), money(b.totalMnt)]);
  rows.push([
    t("payment"),
    b.paidWith && b.paidAt ? t("paidWith", { provider: t(`providers.${b.paidWith}`), date: when(b.paidAt) }) : t("notPaid"),
  ]);
  if (b.refundedMnt > 0) rows.push([t("refundLabel"), t("refunded", { amount: money(b.refundedMnt) })]);
  if (b.refundPendingMnt > 0) rows.push([t("refundLabel"), t("refundPending", { amount: money(b.refundPendingMnt) })]);
  if (b.refundFailed) rows.push([t("refundLabel"), t("refundFailed")]);
  if (b.cancelledAt) {
    const by = (["guest", "host", "unavailable"] as const).find((r) => r === b.cancellationReason) ?? "guest";
    rows.push([t("cancelledLabel"), `${t(`cancelledBy.${audience}.${by}`)} · ${when(b.cancelledAt)}`]);
  }

  return (
    <dl className="divide-y divide-border text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="grid gap-1 px-5 py-3 sm:grid-cols-[12rem_1fr]">
          <dt className="text-muted">{k}</dt>
          <dd className="font-medium break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
