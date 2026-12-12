export type DashboardArea = "tourist" | "owner" | "admin";

/** Sidebar items per area. `key` maps to messages "Dashboard.nav.<key>". */
export const dashboardNav = {
  tourist: [
    { key: "overview", href: "/tourist" },
    { key: "trips", href: "/tourist/trips" },
    { key: "reviews", href: "/tourist/reviews" },
    { key: "favorites", href: "/tourist/favorites" },
    { key: "settings", href: "/tourist/settings" },
  ],
  owner: [
    { key: "overview", href: "/owner" },
    { key: "listings", href: "/owner/properties" },
    { key: "bookings", href: "/owner/bookings" },
    { key: "calendar", href: "/owner/calendar" },
    { key: "reviews", href: "/owner/reviews" },
    { key: "payouts", href: "/owner/payouts" },
    { key: "settings", href: "/owner/settings" },
  ],
  admin: [
    { key: "overview", href: "/admin" },
    { key: "hosts", href: "/admin/hosts" },
    { key: "listings", href: "/admin/listings" },
    { key: "reviews", href: "/admin/reviews" },
    { key: "spots", href: "/admin/spots" },
  ],
} as const;

export type DashboardNavKey = (typeof dashboardNav)[DashboardArea][number]["key"];

/** Sections that are linked but built in later phases → shown as "coming soon". */
export function placeholderSection(area: DashboardArea, slug: string): DashboardNavKey | null {
  const item = dashboardNav[area].find((i) => i.href === `/${area}/${slug}`);
  return item ? item.key : null;
}
