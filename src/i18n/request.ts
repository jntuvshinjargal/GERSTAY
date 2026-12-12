import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { routing } from "./routing";

export default getRequestConfig(async (params) => {
  // An explicit locale (getTranslations({ locale }), as emails do) wins.
  // Otherwise prefer the `[locale]` root param: it keeps pages statically renderable with
  // Cache Components. Root params are unavailable in Server Actions and Route
  // Handlers, so fall back to the locale next-intl resolves from the request.
  // Note: don't destructure `params`; `requestLocale` is a lazy getter that
  // reads request headers, which would make every page dynamic.
  let candidate: string | undefined = params.locale;
  if (!candidate) {
    try {
      candidate = await rootLocale();
    } catch {
      candidate = await params.requestLocale;
    }
  }
  const locale = hasLocale(routing.locales, candidate) ? candidate : routing.defaultLocale;

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    timeZone: "Asia/Ulaanbaatar",
  };
});
