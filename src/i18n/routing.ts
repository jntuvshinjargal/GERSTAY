import { defineRouting } from "next-intl/routing";

export const locales = ["en", "mn", "zh"] as const;
export type Locale = (typeof locales)[number];

export const routing = defineRouting({
  locales,
  defaultLocale: "en",
  localePrefix: "always",
  localeCookie: { name: "GERSTAY_LOCALE", maxAge: 60 * 60 * 24 * 365 },
});

/** BCP 47 tags for the <html lang> attribute and Intl APIs. */
export const htmlLang: Record<Locale, string> = {
  en: "en",
  mn: "mn-MN",
  zh: "zh-Hans",
};

/** Native names shown in the language switcher. */
export const localeLabels: Record<Locale, { native: string; short: string }> = {
  en: { native: "English", short: "EN" },
  mn: { native: "Монгол", short: "МН" },
  zh: { native: "中文", short: "中文" },
};
