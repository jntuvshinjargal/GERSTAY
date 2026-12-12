/**
 * Seasonal opening. A listing with start/end months is bookable only in those
 * months; the range may wrap the new year (e.g. Nov → Mar). Availability for a
 * night = in season AND NOT inventory_days.is_closed. The SQL twin is the
 * gerstay_in_season() function (migration 0004).
 */
export function inSeason(month: number, start: number | null, end: number | null): boolean {
  if (start == null || end == null) return true;
  return start <= end ? month >= start && month <= end : month >= start || month <= end;
}

/** Month (1–12) of an ISO date string. */
export const monthOf = (iso: string) => Number(iso.slice(5, 7));
