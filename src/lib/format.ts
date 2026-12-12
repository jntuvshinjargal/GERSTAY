import type { createFormatter } from "next-intl";

type Formatter = ReturnType<typeof createFormatter>;

/** ₮180,000 (whole tögrög, narrow symbol in every locale). */
export const formatMnt = (format: Formatter, amount: number) =>
  format.number(amount, {
    style: "currency",
    currency: "MNT",
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 0,
  });

/** "Jun 5 – 7, 2026" from ISO dates (YYYY-MM-DD). */
export const formatStayRange = (format: Formatter, checkIn: string, checkOut: string) =>
  format.dateTimeRange(new Date(`${checkIn}T00:00:00Z`), new Date(`${checkOut}T00:00:00Z`), {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/** ₮1.2M, for chart axes. */
export const formatMntCompact = (format: Formatter, amount: number) =>
  format.number(amount, {
    style: "currency",
    currency: "MNT",
    currencyDisplay: "narrowSymbol",
    notation: "compact",
    maximumFractionDigits: 1,
  });

/** 42% from 0.42. */
export const formatPercent = (format: Formatter, share: number) => format.number(share, { style: "percent", maximumFractionDigits: 0 });
