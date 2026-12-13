import { ArrowLeft, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/** Placeholder for routes built in later phases, so navigation never dead-ends. */
export function ComingSoon({ title }: { title: string }) {
  const t = useTranslations("ComingSoon");
  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center px-4 py-24 text-center sm:py-32">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary/15 px-3 py-1 text-xs font-semibold text-secondary-ink">
        <Sparkles aria-hidden className="size-3.5" />
        {t("badge")}
      </span>
      <h1 className="mt-5 text-balance text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-4 text-muted">{t("body")}</p>
      <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-8" })}>
        <ArrowLeft aria-hidden />
        {t("back")}
      </Link>
    </section>
  );
}
