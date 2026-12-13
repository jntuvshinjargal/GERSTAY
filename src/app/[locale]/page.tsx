import type { Metadata } from "next";
import { locale as rootLocale } from "next/root-params";
import { Destinations } from "@/components/home/destinations";
import { FeaturedStays } from "@/components/home/featured-stays";
import { Features } from "@/components/home/features";
import { Hero } from "@/components/home/hero";
import { OwnerCta } from "@/components/home/owner-cta";
import type { Locale } from "@/i18n/routing";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: alternates("/", (await rootLocale()) as Locale) };
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <Destinations />
      <FeaturedStays />
      <Features />
      <OwnerCta />
    </>
  );
}
