import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { cacheLife } from "next/cache";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { siteOpenGraph } from "@/lib/seo";
import { htmlLang, locales, routing } from "@/i18n/routing";
import { appUrl } from "@/server/app-url";
import "../globals.css";

const inter = Inter({
  subsets: ["latin", "cyrillic"],
  variable: "--font-inter",
  display: "swap",
});

// Chinese uses the system CJK fonts (see --font-sans in globals.css). A
// self-hosted Noto Sans SC needed ~300 @font-face rules (280 KB of
// render-blocking CSS) on every page, even where no Chinese was shown.

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  const locale = await rootLocale();
  const lang = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  return {
    metadataBase: new URL(appUrl()),
    title: { default: t("title"), template: "%s · GERSTAY" },
    description: t("description"),
    applicationName: "GERSTAY",
    // No canonical here: it would be inherited by every page. Public pages set
    // their own with alternates() from src/lib/seo.ts.
    openGraph: { ...siteOpenGraph(lang), title: t("title"), description: t("description") },
    twitter: { card: "summary_large_image" },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f8fb" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1524" },
  ],
};

async function currentYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

export default async function LocaleLayout({ children }: LayoutProps<"/[locale]">) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) notFound();
  const year = await currentYear();

  return (
    <html
      lang={htmlLang[locale]}
      suppressHydrationWarning
      className={inter.variable}
    >
      <body className="flex min-h-dvh flex-col font-sans">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
          storageKey="gerstay-theme"
        >
          <NextIntlClientProvider>
            <Header />
            <main id="main" className="flex-1">
              {children}
            </main>
            <Footer year={year} />
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
