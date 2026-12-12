"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Menu } from "@/components/ui/menu";
import { cn } from "@/lib/utils";

const noopSubscribe = () => () => {};

export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations("Theme");
  const { theme, setTheme } = useTheme();
  // The theme is only known on the client; render a neutral icon until hydrated.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const options = [
    { key: "light", label: t("light"), icon: <Sun /> },
    { key: "dark", label: t("dark"), icon: <Moon /> },
    { key: "system", label: t("system"), icon: <Monitor /> },
  ] as const;

  return (
    <Menu
      label={t("label")}
      triggerClassName={cn("w-10 justify-center px-0", className)}
      trigger={
        <>
          <Sun aria-hidden className="size-[18px] dark:hidden" />
          <Moon aria-hidden className="hidden size-[18px] dark:block" />
        </>
      }
      items={options.map((o) => ({
        key: o.key,
        label: o.label,
        icon: o.icon,
        selected: mounted && theme === o.key,
        onSelect: () => setTheme(o.key),
      }))}
    />
  );
}
