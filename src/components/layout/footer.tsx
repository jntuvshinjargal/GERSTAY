import { useTranslations } from "next-intl";
import { Logo } from "@/components/brand/logo";
import { Link } from "@/i18n/navigation";

export function Footer({ year }: { year: number }) {
  const t = useTranslations("Footer");
  const nav = useTranslations("Nav");

  const columns = [
    {
      title: t("travellers"),
      links: [
        { href: "/search", label: nav("stays") },
        { href: "/explore", label: nav("explore") },
        { href: "/signup", label: nav("signup") },
      ],
    },
    {
      title: t("hosts"),
      links: [
        { href: "/signup/owner", label: t("listProperty") },
        { href: "/login", label: t("hostDashboard") },
      ],
    },
    {
      title: t("company"),
      links: [
        { href: "/about", label: t("about") },
        { href: "/help", label: t("help") },
        { href: "/privacy", label: t("privacy") },
      ],
    },
  ];

  return (
    <footer className="mt-24 border-t border-border bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)] lg:px-8">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-muted">{t("tagline")}</p>
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <h2 className="text-sm font-semibold">{col.title}</h2>
            <ul className="mt-4 space-y-2.5">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-sm text-muted transition-colors hover:text-primary">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-7xl px-4 py-6 text-xs text-muted sm:px-6 lg:px-8">
          {t("rights", { year })}
        </p>
      </div>
    </footer>
  );
}
