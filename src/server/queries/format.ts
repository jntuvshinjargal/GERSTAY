import "server-only";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { aimagCodes } from "@/lib/aimags";

// Strings that client components would otherwise build with Intl. Browsers
// ship uneven locale data (Chromium builds may lack Mongolian entirely), so
// formatting on the server keeps hydration exact and the output correct.

/** Aimag <option>s, sorted by their translated name. */
export async function getAimagOptions() {
  const [t, locale] = await Promise.all([getTranslations("Aimag"), getLocale()]);
  const collator = new Intl.Collator(locale);
  return aimagCodes
    .map((code) => ({ value: code, label: t(code) }))
    .sort((a, b) => collator.compare(a.label, b.label));
}

/** January…December in the request locale. */
export async function getMonthNames() {
  const format = await getFormatter();
  return Array.from({ length: 12 }, (_, i) =>
    format.dateTime(new Date(Date.UTC(2026, i, 15)), { month: "long", timeZone: "UTC" }),
  );
}
