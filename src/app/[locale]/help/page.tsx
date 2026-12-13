import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ComingSoon } from "@/components/coming-soon";
import { noIndex } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Pages");
  return { title: t("help"), robots: noIndex };
}

export default async function HelpPage() {
  const t = await getTranslations("Pages");
  return <ComingSoon title={t("help")} />;
}
