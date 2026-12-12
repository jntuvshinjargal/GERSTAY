import { useTranslations } from "next-intl";
import { Suspense, type ReactNode } from "react";
import { DashboardNav, DashboardNavStatic } from "./dashboard-nav";
import type { DashboardArea } from "./nav-config";
import { RoleGuard } from "./role-guard";

/**
 * Dashboard frame: sidebar (static shell) + content. Content is rendered only
 * after the session and role are verified server-side.
 */
export function DashboardShell({ area, children }: { area: DashboardArea; children: ReactNode }) {
  const t = useTranslations("Dashboard");
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[220px_1fr] lg:gap-10 lg:px-8 lg:py-10">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <p className="mb-3 hidden px-3 text-xs font-semibold uppercase tracking-wider text-muted lg:block">
          {t(`area.${area}`)}
        </p>
        <nav aria-label={t(`area.${area}`)}>
          <Suspense fallback={<DashboardNavStatic area={area} />}>
            <DashboardNav area={area} />
          </Suspense>
        </nav>
      </aside>
      <div className="min-w-0">
        <Suspense fallback={<DashboardSkeleton />}>
          <RoleGuard roles={[area === "admin" ? "admin" : area]}>{children}</RoleGuard>
        </Suspense>
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div aria-busy className="space-y-6">
      <div className="h-8 w-64 animate-pulse rounded-lg bg-surface-muted" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-surface-muted" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
    </div>
  );
}
