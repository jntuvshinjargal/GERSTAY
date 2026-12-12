import { useTranslations } from "next-intl";
import { Landscape } from "./landscape";
import { SearchBar } from "./search-bar";

export function Hero() {
  const t = useTranslations("Hero");
  return (
    <section className="relative isolate overflow-hidden bg-twilight text-white">
      <Landscape className="absolute inset-x-0 bottom-0 -z-10 h-[78%] w-full" />
      {/* soft vignette keeps text legible over the sky */}
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/25 via-transparent to-transparent" />
      <div className="mx-auto flex min-h-[640px] max-w-7xl flex-col justify-start px-4 pb-40 pt-16 sm:px-6 md:min-h-[680px] md:pt-24 lg:px-8">
        <p className="inline-flex w-fit items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-medium tracking-wide backdrop-blur-md">
          <span className="size-1.5 rounded-full bg-accent" aria-hidden />
          {t("eyebrow")}
        </p>
        <h1 className="mt-6 max-w-3xl text-balance text-4xl font-extrabold leading-[1.08] tracking-tight drop-shadow-sm sm:text-5xl lg:text-6xl">
          {t("title")}
        </h1>
        <p className="mt-5 max-w-2xl text-pretty text-base leading-relaxed text-white/85 sm:text-lg">
          {t("subtitle")}
        </p>
        <div className="mt-10">
          <SearchBar />
        </div>
      </div>
    </section>
  );
}
