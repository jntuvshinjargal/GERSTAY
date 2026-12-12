import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Landscape } from "@/components/home/landscape";

/** Two-column auth layout: twilight brand panel (desktop) + form card. */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const t = useTranslations("Auth");
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:gap-12 lg:px-8 lg:py-16">
      <aside className="relative isolate hidden min-h-[560px] overflow-hidden rounded-3xl bg-twilight p-10 text-white shadow-lift lg:flex lg:flex-col">
        <Landscape className="absolute inset-x-0 bottom-0 -z-10 h-[70%] w-full" />
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-white/70">GERSTAY</p>
        <h2 className="mt-4 max-w-sm text-balance text-3xl font-bold leading-tight">{t("panelTitle")}</h2>
        <p className="mt-3 max-w-sm text-white/80">{t("panelBody")}</p>
      </aside>

      <section className="mx-auto w-full max-w-md self-center">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
        <div className="mt-8">{children}</div>
        {footer && <div className="mt-8 text-center text-sm text-muted">{footer}</div>}
      </section>
    </div>
  );
}
