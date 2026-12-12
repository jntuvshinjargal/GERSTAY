import { Sparkles } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { placeholderSection } from "@/components/dashboard/nav-config";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";

// Sidebar sections that later phases build. Unknown paths 404.
export default async function TouristSectionPage({ params }: PageProps<"/[locale]/tourist/[...section]">) {
  const { section } = await params;
  const key = section.length === 1 ? placeholderSection("tourist", section[0]!) : null;
  if (!key) notFound();
  const [nav, t] = await Promise.all([getTranslations("Dashboard.nav"), getTranslations("ComingSoon")]);
  return (
    <div className="space-y-6">
      <PageHeader title={nav(key)} />
      <Panel>
        <EmptyState icon={Sparkles} title={t("badge")} body={t("body")} />
      </Panel>
    </div>
  );
}
