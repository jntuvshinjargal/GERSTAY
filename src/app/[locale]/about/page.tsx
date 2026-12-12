import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ComingSoon } from "@/components/coming-soon";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Pages");
  return { title: t("about") };
}

export default async function AboutPage() {
  const t = await getTranslations("Pages");
  return <ComingSoon title={t("about")} />;
}
