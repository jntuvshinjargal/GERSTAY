import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader, Panel } from "@/components/dashboard/ui";
import { NewListingForm } from "@/components/listing/new-listing-form";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/server/auth/session";
import { getAimagOptions } from "@/server/queries/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Listing.new");
  return { title: t("title") };
}

export default async function NewListingPage() {
  await requireRole("owner");
  const [t, aimagOptions] = await Promise.all([getTranslations("Listing"), getAimagOptions()]);
  return (
    <div className="max-w-2xl space-y-6">
      <Link href="/owner/properties" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground">
        <ArrowLeft aria-hidden className="size-4" />
        {t("back")}
      </Link>
      <PageHeader title={t("new.title")} subtitle={t("new.subtitle")} />
      <Panel className="p-6">
        <NewListingForm aimagOptions={aimagOptions} />
      </Panel>
    </div>
  );
}
