import { DashboardShell } from "@/components/dashboard/shell";

export default function TouristLayout({ children }: LayoutProps<"/[locale]/tourist">) {
  return <DashboardShell area="tourist">{children}</DashboardShell>;
}
