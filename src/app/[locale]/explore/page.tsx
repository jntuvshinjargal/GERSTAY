import { ArrowLeft, CalendarDays, Info, Map as MapIcon } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ExploreMapLazy } from "@/components/explore/explore-map-lazy";
import { LocateButton } from "@/components/explore/locate-button";
import { SpotIcon } from "@/components/explore/spot-icon";
import { selectClass } from "@/components/listing/form-bits";
import { StayCard } from "@/components/property/stay-card";
import { buttonVariants } from "@/components/ui/button";
import { WeatherCard, WeatherSkeleton } from "@/components/weather/weather-card";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { aimagCenters } from "@/lib/aimags";
import { parseExploreParams, radiusOptions, type ExploreParams } from "@/lib/explore/params";
import { cn } from "@/lib/utils";
import { getAimagOptions } from "@/server/queries/format";
import { getFeaturedSpots, getOverview, getSpot, getSpotsNear, getStaysNear, type Spot, type SpotNear, type StayNear } from "@/server/queries/explore";
import { locale as rootLocale } from "next/root-params";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Explore");
  return { title: t("metaTitle"), description: t("metaDescription"), alternates: alternates("/explore", (await rootLocale()) as Locale) };
}

// Everything depends on the starting point in the URL, so the page renders at
// request time inside <Suspense>. Weather streams separately so a slow
// forecast never holds up the stays and spots.
export default function ExplorePage({ searchParams }: PageProps<"/[locale]/explore">) {
  return (
    <Suspense fallback={<ExploreSkeleton />}>
      <ExploreContent searchParams={searchParams} />
    </Suspense>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"Explore">>>;

async function locateLabels() {
  const t = await getTranslations("Explore");
  return {
    locate: t("useLocation"),
    locating: t("locating"),
    denied: t("locationDenied"),
    unsupported: t("locationUnsupported"),
    failed: t("locationFailed"),
  };
}

async function ExploreContent({ searchParams }: { searchParams: PageProps<"/[locale]/explore">["searchParams"] }) {
  const p = parseExploreParams(await searchParams);
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("Explore");

  // Resolve the starting point.
  let origin: { lat: number; lng: number; label: string; kind: "you" | "place" } | null = null;
  let spot: Spot | null = null;
  if (p.spot) {
    spot = await getSpot(p.spot, locale);
    if (spot) origin = { lat: spot.lat, lng: spot.lng, label: spot.name, kind: "place" };
  } else if (p.near) {
    origin = { lat: p.near[0], lng: p.near[1], label: t("yourLocation"), kind: "you" };
  } else if (p.aimag) {
    const [lat, lng] = aimagCenters[p.aimag];
    origin = { lat, lng, label: (await getTranslations("Aimag"))(p.aimag), kind: "place" };
  }

  if (!origin) return <Overview locale={locale} params={p} t={t} missingSpot={!!p.spot} />;
  return <AroundPoint locale={locale} params={p} origin={origin} spot={spot} t={t} />;
}

async function Overview({ locale, params, t, missingSpot }: { locale: Locale; params: ExploreParams; t: T; missingSpot: boolean }) {
  const [{ spots, stays }, featured, aimags, format, labels] = await Promise.all([
    getOverview(locale),
    getFeaturedSpots(locale),
    getAimagOptions(),
    getFormatter(),
    locateLabels(),
  ]);
  const categories = await getTranslations("SpotCategory");
  const hasOsm = spots.some((s) => s.source === "osm");

  return (
    <div>
      <section className="bg-twilight text-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("title")}</h1>
          <p className="mt-3 max-w-2xl text-lg text-white/85">{t("subtitle")}</p>
          <div className="mt-6">
            <LocateButton labels={labels} auto={params.locate} />
          </div>
          <p className="mt-3 text-xs text-white/70">{t("privacy")}</p>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {missingSpot && (
          <p role="status" className="mb-6 flex items-center gap-2 rounded-xl border border-warm/50 bg-warm/10 px-4 py-3 text-sm">
            <Info aria-hidden className="size-4" />
            {t("spotMissing")}
          </p>
        )}

        <section id="places" aria-labelledby="places-title">
          <h2 id="places-title" className="text-xl font-semibold">
            {t("pickPlace")}
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {featured.map((s) => {
              return (
                <li key={s.id}>
                  <Link
                    href={{ pathname: "/explore", query: { spot: s.id } }}
                    className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-2 text-sm font-medium hover:border-primary hover:text-primary"
                  >
                    <SpotIcon category={s.category} className="size-4 text-secondary" />
                    <span lang={s.locale !== locale ? s.locale : undefined}>{s.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Form action={`/${locale}/explore`} className="mt-4 flex flex-wrap items-center gap-2">
            <label htmlFor="aimag" className="text-sm text-muted">
              {t("orProvince")}
            </label>
            <select id="aimag" name="aimag" required defaultValue="" className={cn(selectClass, "h-10 w-auto min-w-48")}>
              <option value="" disabled>
                {t("chooseProvince")}
              </option>
              {aimags.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
            <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
              {t("go")}
            </button>
          </Form>
        </section>

        <section aria-labelledby="map-title" className="mt-10">
          <h2 id="map-title" className="text-xl font-semibold">
            {t("mapTitle")}
          </h2>
          <p className="mt-1 text-sm text-muted">{t("mapCounts", { spots: spots.length, stays: stays.length })}</p>
          <div className="mt-4 h-[28rem]">
            <ExploreMapLazy
              origin={null}
              stays={stays.map((s) => stayPin(s, locale, format))}
              spots={spots.map((s) => ({
                id: s.id,
                name: s.name,
                lat: s.lat,
                lng: s.lng,
                href: `/${locale}/explore?spot=${s.id}`,
                labelled: s.isFeatured,
              }))}
              labels={{ region: t("mapLabel"), unavailable: t("mapUnavailable") }}
            />
          </div>
          <Credits osm={hasOsm} t={t} />
        </section>

        <section aria-labelledby="featured-title" className="mt-10">
          <h2 id="featured-title" className="text-xl font-semibold">
            {t("featuredTitle")}
          </h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((s) => (
              <li key={s.id}>
                <SpotCard spot={s} locale={locale} category={categories(s.category as "lake")} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

async function AroundPoint({
  locale,
  params,
  origin,
  spot,
  t,
}: {
  locale: Locale;
  params: ExploreParams;
  origin: { lat: number; lng: number; label: string; kind: "you" | "place" };
  spot: Spot | null;
  t: T;
}) {
  const [{ stays, widened }, spots, format, labels, categories] = await Promise.all([
    getStaysNear(origin.lat, origin.lng, params.radius, locale),
    getSpotsNear(origin.lat, origin.lng, params.radius, locale, { excludeId: spot?.id }),
    getFormatter(),
    locateLabels(),
    getTranslations("SpotCategory"),
  ]);
  const hasOsm = spots.some((s) => s.source === "osm") || spot?.source === "osm";
  const km = (n: number) => t("distance", { km: format.number(Math.round(n)) });
  const keep = { ...(params.spot ? { spot: params.spot } : {}), ...(params.near ? { near: params.near.join(",") } : {}), ...(params.aimag ? { aimag: params.aimag } : {}) };

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft aria-hidden className="size-4" />
        {t("allOfMongolia")}
      </Link>

      <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          {spot && <p className="text-sm font-medium text-secondary-ink">{categories(spot.category as "lake")}</p>}
          <h1 lang={spot && spot.locale !== locale ? spot.locale : undefined} className="text-3xl font-bold tracking-tight">
            {origin.kind === "you" ? t("nearYou") : t("around", { place: origin.label })}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Form action={`/${locale}/explore`} className="flex items-center gap-2">
            {Object.entries(keep).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <label htmlFor="radius" className="text-sm text-muted">
              {t("within")}
            </label>
            <select id="radius" name="radius" defaultValue={params.radius} className={cn(selectClass, "h-10 w-auto")}>
              {radiusOptions.map((r) => (
                <option key={r} value={r}>
                  {km(r)}
                </option>
              ))}
            </select>
            <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
              {t("update")}
            </button>
          </Form>
          {origin.kind !== "you" && <LocateButton labels={labels} radius={params.radius} variant="outline" />}
        </div>
      </header>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-10">
          {spot && (
            <section aria-label={spot.name} className="rounded-2xl border border-border bg-surface p-5">
              {spot.description && (
                <p lang={spot.locale !== locale ? spot.locale : undefined} className="leading-relaxed">
                  {spot.description}
                </p>
              )}
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
                {spot.bestSeason && (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays aria-hidden className="size-4" />
                    {t("bestSeason", { season: spot.bestSeason })}
                  </span>
                )}
                <a
                  href={`https://www.openstreetmap.org/?mlat=${spot.lat}&mlon=${spot.lng}#map=11/${spot.lat}/${spot.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-primary hover:underline"
                >
                  <MapIcon aria-hidden className="size-4" />
                  {t("openMap")}
                </a>
              </p>
            </section>
          )}

          <div className="h-[26rem]">
            <ExploreMapLazy
              origin={origin}
              stays={stays.map((s) => stayPin(s, locale, format))}
              spots={[
                ...(spot ? [{ id: spot.id, name: spot.name, lat: spot.lat, lng: spot.lng, href: `/${locale}/explore?spot=${spot.id}`, labelled: true, active: true }] : []),
                ...spots.map((s) => ({
                  id: s.id,
                  name: s.name,
                  lat: s.lat,
                  lng: s.lng,
                  href: `/${locale}/explore?spot=${s.id}&radius=${params.radius}`,
                  labelled: s.source === "curated",
                })),
              ]}
              labels={{ region: t("mapLabel"), unavailable: t("mapUnavailable") }}
            />
          </div>

          <section aria-labelledby="stays-title">
            <h2 id="stays-title" className="text-xl font-semibold">
              {spot ? t("staysNearSpot") : t("staysNearby")}
            </h2>
            {widened && (
              <p role="status" className="mt-2 flex items-center gap-2 text-sm text-muted">
                <Info aria-hidden className="size-4" />
                {t("widened", { km: km(params.radius) })}
              </p>
            )}
            {stays.length ? (
              <ul className="mt-4 grid gap-5 sm:grid-cols-2">
                {stays.map((s) => (
                  <li key={s.id}>
                    <StayCard stay={s} meta={km(s.distanceKm)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-muted">{t("noStays")}</p>
            )}
          </section>

          <section aria-labelledby="spots-title">
            <h2 id="spots-title" className="text-xl font-semibold">
              {spot ? t("moreSpots") : t("spotsNearby")}
            </h2>
            {spots.length ? (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {spots.map((s) => (
                  <li key={s.id}>
                    <SpotRow spot={s} locale={locale} radius={params.radius} category={categories(s.category as "lake")} distance={km(s.distanceKm)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-muted">{t("noSpots", { km: km(params.radius) })}</p>
            )}
            <Credits osm={hasOsm} t={t} />
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Suspense fallback={<WeatherSkeleton />}>
            <WeatherCard lat={origin.lat} lng={origin.lng} title={t("weatherAt", { place: origin.kind === "you" ? t("yourLocation") : origin.label })} />
          </Suspense>
          {origin.kind === "you" && <p className="text-xs text-muted">{t("privacy")}</p>}
        </aside>
      </div>
    </div>
  );
}

function stayPin(s: StayNear, locale: Locale, format: Awaited<ReturnType<typeof getFormatter>>) {
  return {
    id: s.id,
    name: s.name,
    lat: s.lat,
    lng: s.lng,
    pin: s.minPriceMnt != null ? `₮${format.number(s.minPriceMnt, { notation: "compact", maximumFractionDigits: 0 })}` : "•",
    href: `/${locale}/stays/${s.slug}`,
  };
}

function SpotCard({ spot, locale, category }: { spot: Spot; locale: Locale; category: string }) {
  return (
    <Link
      href={{ pathname: "/explore", query: { spot: spot.id } }}
      className="group flex h-full gap-4 rounded-2xl border border-border bg-surface p-4 transition-shadow hover:shadow-lift"
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-secondary/15 text-secondary">
        <SpotIcon category={spot.category} className="size-6" />
      </span>
      <span className="min-w-0">
        <span lang={spot.locale !== locale ? spot.locale : undefined} className="block font-semibold group-hover:text-primary">
          {spot.name}
        </span>
        <span className="block text-sm text-muted">
          {category}
          {spot.bestSeason && <> · {spot.bestSeason}</>}
        </span>
        {spot.description && (
          <span lang={spot.locale !== locale ? spot.locale : undefined} className="mt-1 line-clamp-2 block text-sm text-muted">
            {spot.description}
          </span>
        )}
      </span>
    </Link>
  );
}

function SpotRow({ spot, locale, radius, category, distance }: { spot: SpotNear; locale: Locale; radius: number; category: string; distance: string }) {
  return (
    <Link
      href={{ pathname: "/explore", query: { spot: spot.id, radius: String(radius) } }}
      className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3 hover:border-primary"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary/15 text-secondary">
        <SpotIcon category={spot.category} className="size-5" />
      </span>
      <span className="min-w-0">
        <span lang={spot.locale !== locale ? spot.locale : undefined} className="block truncate font-medium">
          {spot.name}
        </span>
        <span className="block text-sm text-muted">
          {category} · {distance}
        </span>
      </span>
    </Link>
  );
}

function Credits({ osm, t }: { osm: boolean; t: T }) {
  if (!osm) return null;
  return (
    <p className="mt-3 text-xs text-muted">
      {t("osmCredit")}{" "}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
        © OpenStreetMap
      </a>
    </p>
  );
}

function ExploreSkeleton() {
  return (
    <div aria-hidden>
      <div className="h-56 animate-pulse bg-surface-muted" />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="h-8 w-64 animate-pulse rounded bg-surface-muted" />
        <div className="mt-6 h-96 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    </div>
  );
}
