import { Destinations } from "@/components/home/destinations";
import { FeaturedStays } from "@/components/home/featured-stays";
import { Features } from "@/components/home/features";
import { Hero } from "@/components/home/hero";
import { OwnerCta } from "@/components/home/owner-cta";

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
