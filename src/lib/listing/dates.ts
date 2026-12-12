/** Today as YYYY-MM-DD in Mongolia (UTC+8), where every listing is. */
export const todayInMongolia = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ulaanbaatar" }).format(now);

/** "2026-07" ± n months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** First and last day of a "YYYY-MM" month. */
export function monthBounds(month: string): { first: string; last: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return {
    first: `${month}-01`,
    last: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
  };
}

export const isMonth = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
