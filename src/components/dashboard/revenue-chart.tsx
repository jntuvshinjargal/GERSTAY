"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type RevenueBar = {
  key: string;
  /** Axis label, e.g. "Jul". */
  short: string;
  /** Tooltip and table label, e.g. "July 2026". */
  long: string;
  value: number;
  /** Preformatted value, e.g. "₮1,240,000". */
  display: string;
  /** Preformatted secondary line, e.g. "12 room-nights". */
  detail: string;
};

/**
 * Monthly revenue columns: one series, one baseline. Columns are capped at
 * 24px with 4px rounded tops; each column's full-height slot is the hover
 * and focus target. Only the peak and the latest month carry a direct label;
 * the tooltip and the table view carry every value. Strings come preformatted
 * from the server (Intl data differs between browsers).
 */
export function RevenueChart({
  bars,
  ticks,
  max,
  labels,
}: {
  bars: RevenueBar[];
  ticks: { value: number; label: string }[];
  max: number;
  labels: { summary: string; table: string; month: string; revenue: string; detail: string };
}) {
  const [active, setActive] = useState<number | null>(null);
  const peak = bars.reduce((best, b, i) => (b.value > (bars[best]?.value ?? 0) ? i : best), 0);
  const latest = bars.length - 1;
  const pct = (v: number) => (max > 0 ? (v / max) * 100 : 0);

  return (
    <figure className="space-y-3" data-testid="revenue-chart">
      <div className="relative h-56 pl-14 pr-2" role="group" aria-label={labels.summary}>
        {/* Gridlines and y ticks: recessive hairlines. */}
        {ticks.map((t) => (
          <div key={t.value} aria-hidden className="absolute right-2 left-14 border-t border-border" style={{ bottom: `${pct(t.value)}%` }}>
            <span className="absolute -top-2 -left-14 w-12 text-right text-[11px] leading-none text-muted tabular-nums">{t.label}</span>
          </div>
        ))}
        <div className="absolute inset-y-0 right-2 left-14 flex items-end">
          {bars.map((b, i) => {
            const labelled = b.value > 0 && (i === peak || i === latest);
            return (
              <div
                key={b.key}
                tabIndex={0}
                role="img"
                aria-label={`${b.long}: ${b.display}, ${b.detail}`}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive((a) => (a === i ? null : a))}
                onFocus={() => setActive(i)}
                onBlur={() => setActive((a) => (a === i ? null : a))}
                className="group relative flex h-full flex-1 cursor-default items-end justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {labelled && (
                  <span
                    aria-hidden
                    className="absolute left-1/2 -translate-x-1/2 text-[11px] font-medium whitespace-nowrap text-foreground tabular-nums"
                    style={{ bottom: `calc(${pct(b.value)}% + 4px)` }}
                  >
                    {b.display}
                  </span>
                )}
                <span
                  aria-hidden
                  className={cn(
                    "block w-full max-w-6 rounded-t-[4px] bg-[var(--chart-1)] transition-opacity",
                    active === i ? "opacity-80" : "opacity-100",
                  )}
                  style={{ height: `${pct(b.value)}%`, minHeight: b.value > 0 ? 2 : 0, marginInline: 1 }}
                />
                {active === i && (
                  <span
                    role="tooltip"
                    className={cn(
                      "pointer-events-none absolute z-10 w-max max-w-48 rounded-lg border border-border bg-surface px-3 py-2 text-left shadow-lift",
                      // Keep the tooltip inside the plot: hang it off the column's outer edge near either end.
                      i < bars.length / 4 ? "left-0" : i >= (bars.length * 3) / 4 ? "right-0" : "left-1/2 -translate-x-1/2",
                    )}
                    style={{ bottom: `calc(${Math.min(pct(b.value), 70)}% + 24px)` }}
                  >
                    <span className="block text-sm font-semibold tabular-nums">{b.display}</span>
                    <span className="block text-xs text-muted">{b.long}</span>
                    <span className="block text-xs text-muted">{b.detail}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div aria-hidden className="flex pr-2 pl-14">
        {bars.map((b, i) => (
          <span key={b.key} className={cn("flex-1 text-center text-[11px] text-muted", i % 2 === 1 && "max-sm:invisible")}>
            {b.short}
          </span>
        ))}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted hover:text-foreground">{labels.table}</summary>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-border">
              <th scope="col" className="py-1.5 font-medium">{labels.month}</th>
              <th scope="col" className="py-1.5 text-right font-medium">{labels.revenue}</th>
              <th scope="col" className="py-1.5 text-right font-medium">{labels.detail}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {bars.map((b) => (
              <tr key={b.key}>
                <td className="py-1.5">{b.long}</td>
                <td className="py-1.5 text-right tabular-nums">{b.display}</td>
                <td className="py-1.5 text-right text-muted tabular-nums">{b.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
