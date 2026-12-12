import { DashboardShell } from "@/components/dashboard/shell";

export default function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  return <DashboardShell area="admin">{children}</DashboardShell>;
}
