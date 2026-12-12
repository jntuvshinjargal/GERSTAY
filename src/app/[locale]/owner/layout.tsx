import { DashboardShell } from "@/components/dashboard/shell";

export default function OwnerLayout({ children }: LayoutProps<"/[locale]/owner">) {
  return <DashboardShell area="owner">{children}</DashboardShell>;
}
