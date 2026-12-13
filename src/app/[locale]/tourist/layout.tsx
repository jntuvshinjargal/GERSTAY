import type { Metadata } from "next";
import { DashboardShell } from "@/components/dashboard/shell";
import { noIndex } from "@/lib/seo";

/** Dashboards are private: keep them out of search engines. */
export const metadata: Metadata = { robots: noIndex };

export default function TouristLayout({ children }: LayoutProps<"/[locale]/tourist">) {
  return <DashboardShell area="tourist">{children}</DashboardShell>;
}
