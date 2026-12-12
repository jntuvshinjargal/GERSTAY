"use client";

import {
  Building2,
  CalendarDays,
  Heart,
  LayoutDashboard,
  Luggage,
  MapPinned,
  MessageSquareText,
  Settings,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { dashboardNav, type DashboardArea, type DashboardNavKey } from "./nav-config";

const icons: Record<DashboardNavKey, LucideIcon> = {
  overview: LayoutDashboard,
  trips: Luggage,
  favorites: Heart,
  settings: Settings,
  listings: Building2,
  bookings: Luggage,
  calendar: CalendarDays,
  reviews: MessageSquareText,
  payouts: Wallet,
  hosts: Users,
  spots: MapPinned,
};

function NavList({ area, activeHref }: { area: DashboardArea; activeHref: string | null }) {
  const t = useTranslations("Dashboard.nav");
  return (
    <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
      {dashboardNav[area].map((item) => {
        const Icon = icons[item.key];
        const active = activeHref === item.href;
        return (
          <li key={item.href} className="shrink-0">
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-primary text-primary-foreground shadow-soft" : "text-muted hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <Icon aria-hidden className="size-4" />
              {t(item.key)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Highlights the current section. Render inside <Suspense> (reads the URL). */
export function DashboardNav({ area }: { area: DashboardArea }) {
  const pathname = usePathname();
  // Longest matching href wins, so /owner/properties beats /owner.
  const active =
    [...dashboardNav[area]]
      .sort((a, b) => b.href.length - a.href.length)
      .find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))?.href ?? null;
  return <NavList area={area} activeHref={active} />;
}

/** Same links without the active state, for the prerendered shell. */
export function DashboardNavStatic({ area }: { area: DashboardArea }) {
  return <NavList area={area} activeHref={null} />;
}
