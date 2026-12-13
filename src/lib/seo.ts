import type { Metadata } from "next";
import { htmlLang, locales, type Locale } from "@/i18n/routing";

/**
 * Canonical URL and language alternates (hreflang) for a public page.
 * `path` is the locale-less path, e.g. "/stays/blue-pearl-lakeside-camp".
 * Relative URLs resolve against metadataBase (APP_URL) set in the root layout.
 */
export function alternates(path: string, locale: Locale): NonNullable<Metadata["alternates"]> {
  const p = path === "/" ? "" : path;
  return {
    canonical: `/${locale}${p}`,
    languages: {
      ...Object.fromEntries(locales.map((l) => [htmlLang[l], `/${l}${p}`])),
      "x-default": `/en${p}`,
    },
  };
}

/** For pages that should never appear in search results (dashboards, checkout, auth). */
export const noIndex: Metadata["robots"] = { index: false, follow: false };

/** Site-wide Open Graph fields. A page that sets its own `openGraph` replaces the layout's whole object, so it spreads these first. */
export function siteOpenGraph(locale: Locale) {
  return {
    type: "website" as const,
    siteName: "GERSTAY",
    locale: htmlLang[locale].replace("-", "_"),
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "GERSTAY" }],
  };
}
