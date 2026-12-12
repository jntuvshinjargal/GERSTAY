import { Droplets, Mountain, Sun, Waves, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { SectionHeading } from "./section-heading";

const destinations: {
  key: "khuvsgul" | "gobi" | "terelj" | "orkhon";
  query: string;
  icon: LucideIcon;
  gradient: string;
}[] = [
  { key: "khuvsgul", query: "Khövsgöl", icon: Waves, gradient: "from-[#0f4c75] via-[#1d6a96] to-[#7fc4e8]" },
  { key: "gobi", query: "Gobi", icon: Sun, gradient: "from-[#7a3b2e] via-[#d9774f] to-[#f5c27a]" },
  { key: "terelj", query: "Terelj", icon: Mountain, gradient: "from-[#2b2f5a] via-[#5d5aa0] to-[#a99be0]" },
  { key: "orkhon", query: "Orkhon", icon: Droplets, gradient: "from-[#123f3a] via-[#2a7f73] to-[#8fd1c1]" },
];

export function Destinations() {
  const t = useTranslations("Home");
  const d = useTranslations("Destinations");

  return (
    <section aria-labelledby="destinations-title" className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
      <SectionHeading id="destinations-title" title={t("destinationsTitle")} subtitle={t("destinationsSubtitle")} />
      <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {destinations.map(({ key, query, icon: Icon, gradient }) => (
          <li key={key}>
            <Link
              href={{ pathname: "/search", query: { q: query } }}
              className={`group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-2xl bg-gradient-to-br ${gradient} p-5 text-white shadow-soft transition-shadow hover:shadow-lift`}
            >
              <Icon
                aria-hidden
                strokeWidth={1.2}
                className="absolute -right-6 -top-6 size-40 text-white/15 transition-transform duration-500 group-hover:rotate-6 group-hover:scale-110"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/5 to-transparent" />
              <div className="relative">
                <h3 className="text-lg font-bold leading-tight">{d(`${key}.name`)}</h3>
                <p className="mt-1 text-sm text-white/85">{d(`${key}.blurb`)}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
