import { getFormatter, getTranslations } from "next-intl/server";
import { niceTicks } from "@/lib/chart";
import { formatMnt, formatMntCompact } from "@/lib/format";
import type { MonthRevenue } from "@/server/queries/kpis";
import { RevenueChart } from "./revenue-chart";

/** Formats 12 months of revenue on the server and hands them to the chart. */
export async function RevenuePanel({ months }: { months: MonthRevenue[] }) {
  const [t, format] = await Promise.all([getTranslations("Kpi"), getFormatter()]);
  const max = Math.max(0, ...months.map((m) => m.revenueMnt));
  const { ticks, top } = niceTicks(max);
  const date = (m: string) => new Date(`${m}-01T00:00:00Z`);
  const total = months.reduce((a, m) => a + m.revenueMnt, 0);
  return (
    <RevenueChart
      max={top}
      ticks={ticks.map((v) => ({ value: v, label: v === 0 ? "0" : formatMntCompact(format, v) }))}
      bars={months.map((m) => ({
        key: m.month,
        short: format.dateTime(date(m.month), { month: "short", timeZone: "UTC" }),
        long: format.dateTime(date(m.month), { month: "long", year: "numeric", timeZone: "UTC" }),
        value: m.revenueMnt,
        display: formatMnt(format, m.revenueMnt),
        detail: t("roomNights", { count: m.roomNights }),
      }))}
      labels={{
        summary: t("chartSummary", { total: formatMnt(format, total) }),
        table: t("showTable"),
        month: t("month"),
        revenue: t("revenue"),
        detail: t("roomNightsLabel"),
      }}
    />
  );
}
