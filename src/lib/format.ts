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
