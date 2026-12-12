"use client";

import { Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { Menu } from "@/components/ui/menu";
import { useRouter } from "@/i18n/navigation";
import { localeLabels, locales } from "@/i18n/routing";
import { cn } from "@/lib/utils";

export function LocaleSwitcher({ className }: { className?: string }) {
  const t = useTranslations("Locale");
  const current = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Menu
      label={t("label")}
      triggerClassName={cn(isPending && "opacity-60", className)}
      trigger={
        <>
          <Globe aria-hidden className="size-[18px]" />
          <span>{localeLabels[current].short}</span>
        </>
      }
      items={locales.map((locale) => ({
        key: locale,
        label: (
          <span lang={locale} className="flex items-center justify-between gap-4">
            {localeLabels[locale].native}
            <span className="text-xs text-muted">{localeLabels[locale].short}</span>
          </span>
        ),
        selected: locale === current,
        onSelect: () =>
          startTransition(() => {
            // Read the URL at click time (not during render) so the header stays
            // prerenderable. Keep the path and query, swap only the locale prefix.
            const { pathname, search } = window.location;
            const path = pathname.replace(new RegExp(`^/(${locales.join("|")})(?=/|$)`), "") || "/";
            router.replace(`${path}${search}`, { locale, scroll: false });
          }),
      }))}
    />
  );
}
