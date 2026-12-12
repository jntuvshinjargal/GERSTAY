import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export function OwnerCta() {
  const t = useTranslations("Home.ownerCta");
  return (
    <section className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 lg:px-8">
      <div className="relative isolate overflow-hidden rounded-3xl bg-twilight px-6 py-12 text-white shadow-lift sm:px-12 sm:py-16">
        <div className="absolute -right-16 -top-16 -z-10 size-72 rounded-full bg-accent/40 blur-3xl" aria-hidden />
        <div className="absolute -bottom-24 left-1/3 -z-10 size-72 rounded-full bg-secondary/40 blur-3xl" aria-hidden />
        <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
          <div className="max-w-xl">
            <h2 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">{t("title")}</h2>
            <p className="mt-3 text-white/85">{t("body")}</p>
          </div>
          <Link href="/signup/owner" className={buttonVariants({ variant: "accent", size: "lg" })}>
            {t("button")}
            <ArrowRight aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
