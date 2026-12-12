"use client";

import { CalendarDays, FileText, Images, BedDouble, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const tabs: { key: "details" | "content" | "photos" | "rooms" | "calendar"; path: string; icon: LucideIcon }[] = [
  { key: "details", path: "", icon: SlidersHorizontal },
  { key: "content", path: "/content", icon: FileText },
  { key: "photos", path: "/photos", icon: Images },
  { key: "rooms", path: "/rooms", icon: BedDouble },
  { key: "calendar", path: "/calendar", icon: CalendarDays },
];

/** Editor sections. Render inside <Suspense> (reads the URL). */
export function EditorTabs({ propertyId }: { propertyId: string }) {
  const t = useTranslations("Listing.tabs");
  const pathname = usePathname();
  const base = `/owner/properties/${propertyId}`;
  return (
    <nav aria-label={t("label")} className="-mx-1 overflow-x-auto border-b border-border">
      <ul className="flex min-w-max gap-1 px-1">
        {tabs.map(({ key, path, icon: Icon }) => {
          const href = `${base}${path}`;
          const active = pathname === href;
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                  active ? "border-primary text-primary" : "border-transparent text-muted hover:border-border hover:text-foreground",
                )}
              >
                <Icon aria-hidden className="size-4" />
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function EditorTabsFallback({ propertyId }: { propertyId: string }) {
  const t = useTranslations("Listing.tabs");
  return (
    <nav aria-label={t("label")} className="-mx-1 overflow-x-auto border-b border-border">
      <ul className="flex min-w-max gap-1 px-1">
        {tabs.map(({ key, path, icon: Icon }) => (
          <li key={key}>
            <Link
              href={`/owner/properties/${propertyId}${path}`}
              className="-mb-px inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted"
            >
              <Icon aria-hidden className="size-4" />
              {t(key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
