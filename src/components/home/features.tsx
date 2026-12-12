import { CloudSun, CreditCard, LocateFixed, Tent } from "lucide-react";
import { useTranslations } from "next-intl";

const items = [
  { key: "stays", icon: Tent },
  { key: "nearby", icon: LocateFixed },
  { key: "weather", icon: CloudSun },
  { key: "pay", icon: CreditCard },
] as const;

export function Features() {
  const t = useTranslations("Home");
  return (
    <section aria-labelledby="features-title" className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 lg:px-8">
      <h2 id="features-title" className="max-w-xl text-2xl font-bold tracking-tight sm:text-3xl">
        {t("featuresTitle")}
      </h2>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(({ key, icon: Icon }) => (
          <li key={key} className="rounded-2xl border border-border bg-surface p-6 shadow-soft">
            <span className="inline-flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Icon aria-hidden className="size-5" />
            </span>
            <h3 className="mt-4 font-semibold">{t(`features.${key}.title`)}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t(`features.${key}.body`)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
