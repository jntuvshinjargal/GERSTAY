import { CalendarDays, ChevronLeft, ChevronRight, Info, MapPin, Search, SearchX, Users } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { StayCard } from "@/components/property/stay-card";
import { SearchFilterFields } from "@/components/search/filters";
import { HoverCard } from "@/components/search/hover-sync";
import { FilterPanel, FiltersButton, NearMeButton, ViewToggle } from "@/components/search/search-controls";
import { SearchForm } from "@/components/search/search-form";
import { SearchMapLazy } from "@/components/search/search-map-lazy";
import type { MapItem } from "@/components/search/search-map";
import { PendingArea, SearchShell, ViewPane } from "@/components/search/search-shell";
import { buttonVariants } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { selectClass } from "@/components/listing/form-bits";
import { Link } from "@/i18n/navigation";
import { isAimagCode } from "@/lib/aimags";
import { formatMnt } from "@/lib/format";
import { todayInMongolia } from "@/lib/listing/dates";
import {
  activeFilterCount,
  MAX_GUESTS,
  parseSearchParams,
  ratingOptions,
  sortOptions,
  toSearchQuery,
  type SearchFilters,
  type SearchQuery,
} from "@/lib/search/params";
import { cn } from "@/lib/utils";
import { getAmenities } from "@/server/queries/listings";
import { getAimagOptions } from "@/server/queries/format";
import { searchStays, type SearchResponse } from "@/server/queries/search";
import { locale as rootLocale } from "next/root-params";
import { alternates } from "@/lib/seo";
import type { Locale } from "@/i18n/routing";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SearchPage");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: alternates("/search", (await rootLocale()) as Locale),
  };
}

// Results depend on the query string and live availability, so everything
// below the static frame renders at request time inside <Suspense>.
export default function SearchPage({ searchParams }: PageProps<"/[locale]/search">) {
  return (
    <Suspense fallback={<SearchSkeleton />}>
      <SearchContent searchParams={searchParams} />
    </Suspense>
  );
}

const qs = (query: SearchQuery) => {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) for (const item of Array.isArray(v) ? v : [v]) params.append(k, item);
  const s = params.toString();
  return s ? `?${s}` : "";
};

async function SearchContent({ searchParams }: { searchParams: PageProps<"/[locale]/search">["searchParams"] }) {
  const raw = await searchParams; // request-time from here on, so reading the clock is fine
  const today = todayInMongolia();
  const f = parseSearchParams(raw, today);
  const locale = await getLocale();
  const [result, amenities, aimagOptions, t, s, aimagT, format] = await Promise.all([
    searchStays(f, locale),
    getAmenities(locale),
    getAimagOptions(),
    getTranslations("SearchPage"),
    getTranslations("Search"),
    getTranslations("Aimag"),
    getFormatter(),
  ]);

  const query = toSearchQuery(f, { page: 1 });
  const stayQuery = qs({
    ...(f.checkIn && f.checkOut ? { checkIn: f.checkIn, checkOut: f.checkOut } : {}),
    ...(f.guests > 1 ? { guests: String(f.guests) } : {}),
  });
  const ratingLabels = Object.fromEntries(
    ratingOptions.map((r) => [r, t("ratingMin", { value: format.number(r, { minimumFractionDigits: 1 }) })]),
  );
  const placeNames = result.matchedPlaces.filter(isAimagCode).map((code) => aimagT(code));
  const filterCount = activeFilterCount(f);

  const priced = result.items.map((item) => {
    const nightly = formatMnt(format, item.nightlyMnt);
    const units =
      item.unitsNeeded > 1 ? t("units", { units: item.unitsNeeded, guests: f.guests }) : undefined;
    const price =
      item.totalMnt != null && f.nights
        ? {
            amount: formatMnt(format, item.totalMnt),
            unit: t("totalFor", { nights: f.nights }),
            note: [t("nightly", { price: nightly }), units].filter(Boolean).join(" · "),
          }
        : { amount: nightly, unit: t("perNight"), note: units };
    return {
      item,
      price,
      meta: item.distanceKm != null ? t("distance", { km: format.number(Math.round(item.distanceKm)) }) : undefined,
      pin: `₮${format.number(item.nightlyMnt, { notation: "compact", maximumFractionDigits: 0 })}`,
    };
  });

  const mapItems: MapItem[] = priced.map(({ item, price, pin }) => ({
    id: item.id,
    name: item.name,
    lat: item.lat,
    lng: item.lng,
    pin,
    price: `${price.amount} ${price.unit}`,
    href: `/${locale}/stays/${item.slug}${stayQuery}`,
  }));

  // Inputs are uncontrolled: remount them when the query changes so links
  // like "Clear filters" reset what a guest had ticked. The map stays mounted.
  const formKey = qs(query);
  const heading = f.q ? t("titleQuery", { q: f.q }) : t("title");

  return (
    <SearchShell query={query}>
      <SearchForm action={`/${locale}/search`}>
        {/* Keep map area and origin across filter changes. */}
        {f.bbox && <input type="hidden" name="bbox" value={query.bbox as string} />}
        {f.near && <input type="hidden" name="near" value={query.near as string} />}

        <div className="border-b border-border bg-surface/60">
          <div key={formKey} className="mx-auto grid max-w-[1600px] grid-cols-2 items-end gap-2 px-4 py-3 sm:flex sm:flex-wrap sm:px-6 lg:px-8">
            <label className="col-span-2 min-w-48 flex-[2]">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                <MapPin aria-hidden className="size-3.5 text-primary" />
                {s("where")}
              </span>
              <input
                type="search"
                name="q"
                defaultValue={f.q ?? ""}
                placeholder={s("wherePlaceholder")}
                autoComplete="off"
                maxLength={80}
                className={cn(inputClass, "h-10")}
              />
            </label>
            <label className="min-w-0 flex-1 sm:min-w-36">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                <CalendarDays aria-hidden className="size-3.5 text-primary" />
                {s("checkIn")}
              </span>
              <input type="date" name="checkIn" min={today} defaultValue={f.checkIn ?? ""} className={cn(inputClass, "h-10")} />
            </label>
            <label className="min-w-0 flex-1 sm:min-w-36">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                <CalendarDays aria-hidden className="size-3.5 text-primary" />
                {s("checkOut")}
              </span>
              <input type="date" name="checkOut" min={today} defaultValue={f.checkOut ?? ""} className={cn(inputClass, "h-10")} />
            </label>
            <label className="sm:w-24">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                <Users aria-hidden className="size-3.5 text-primary" />
                {s("guests")}
              </span>
              <input
                type="number"
                name="guests"
                min={1}
                max={MAX_GUESTS}
                defaultValue={f.guests}
                inputMode="numeric"
                className={cn(inputClass, "h-10")}
              />
            </label>
            <button type="submit" className={cn(buttonVariants({ variant: "accent" }), "h-10")}>
              <Search aria-hidden />
              {s("submit")}
            </button>
          </div>
        </div>

        <div className="mx-auto grid max-w-[1600px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:px-8 xl:grid-cols-[15rem_minmax(0,1fr)_minmax(0,0.85fr)]">
          <FilterPanel title={t("filters")} closeLabel={t("close")} doneLabel={t("showResults", { count: result.total })}>
            <SearchFilterFields key={formKey} filters={f} aimags={aimagOptions} amenities={amenities} ratingLabels={ratingLabels} />
          </FilterPanel>

          <ViewPane view="list" className="min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">{heading}</h1>
                <p className="mt-1 text-sm text-muted" role="status">
                  {t("results", { count: result.total })}
                  {placeNames.length > 0 && <> · {t("inPlaces", { places: format.list(placeNames, { type: "conjunction" }) })}</>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <FiltersButton label={filterCount ? t("filtersCount", { count: filterCount }) : t("filters")} />
                <NearMeButton label={t("nearMe")} busyLabel={t("locating")} deniedLabel={t("locationDenied")} />
                <label className="flex items-center gap-2 text-sm">
                  <span className="sr-only sm:not-sr-only sm:whitespace-nowrap sm:text-muted">{t("sort")}</span>
                  <select key={formKey} name="sort" defaultValue={f.sort} data-auto className={cn(selectClass, "h-10 w-auto")}>
                    {sortOptions
                      .filter((o) => o !== "distance" || f.near)
                      .map((o) => (
                        <option key={o} value={o}>
                          {t(`sorts.${o}`)}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            </div>

            <Notices filters={f} t={t} />

            <PendingArea className="mt-5">
              {result.items.length ? (
                <>
                  {/* Gives the cards' h3 titles a parent heading for screen-reader navigation. */}
                  <h2 className="sr-only">{t("results", { count: result.total })}</h2>
                  <ul className="grid gap-5 sm:grid-cols-2">
                    {priced.map(({ item, price, meta }) => (
                      <HoverCard key={item.id} id={item.id}>
                        <StayCard stay={item} href={`/stays/${item.slug}${stayQuery}`} price={price} meta={meta} />
                      </HoverCard>
                    ))}
                  </ul>
                </>
              ) : (
                <EmptyResults filters={f} result={result} t={t} />
              )}
              <Pagination filters={f} result={result} t={t} />
            </PendingArea>
          </ViewPane>

          <ViewPane view="map" className="h-[calc(100dvh-12rem)] min-h-96 lg:col-start-2 xl:sticky xl:top-20 xl:col-start-3 xl:self-start xl:row-start-1 xl:h-[calc(100dvh-6.5rem)]">
            <SearchMapLazy
              items={mapItems}
              bbox={f.bbox}
              labels={{ searchArea: t("searchArea"), unavailable: t("mapUnavailable"), region: t("mapLabel") }}
            />
          </ViewPane>
        </div>
      </SearchForm>
      <ViewToggle listLabel={t("list")} mapLabel={t("map")} />
    </SearchShell>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"SearchPage">>>;

function Notices({ filters: f, t }: { filters: SearchFilters; t: T }) {
  const notes: { key: string; text: string; action?: { label: string; query: SearchQuery } }[] = [];
  if (f.dateIssue) notes.push({ key: "date", text: t(`dateIssue.${f.dateIssue}`) });
  else if (!f.checkIn) notes.push({ key: "nodates", text: t("datesHint") });
  if (f.bbox)
    notes.push({ key: "area", text: t("areaActive"), action: { label: t("clearArea"), query: toSearchQuery(f, { bbox: null, page: 1 }) } });
  if (!notes.length) return null;
  return (
    <ul className="mt-4 space-y-2">
      {notes.map((n) => (
        <li
          key={n.key}
          className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3.5 py-2.5 text-sm",
            n.key === "date" ? "border-warm/50 bg-warm/10" : "border-primary/25 bg-primary/5",
          )}
        >
          <Info aria-hidden className="size-4 shrink-0 text-primary" />
          <span className="flex-1">{n.text}</span>
          {n.action && (
            <Link href={{ pathname: "/search", query: n.action.query }} className="font-medium text-primary hover:underline">
              {n.action.label}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function EmptyResults({ filters: f, result, t }: { filters: SearchFilters; result: SearchResponse; t: T }) {
  if (result.total > 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
        <p className="text-muted">{t("pastEnd")}</p>
        <Link href={{ pathname: "/search", query: toSearchQuery(f, { page: 1 }) }} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-4")}>
          {t("firstPage")}
        </Link>
      </div>
    );
  }
  const suggestions: { label: string; query: SearchQuery }[] = [];
  if (f.bbox) suggestions.push({ label: t("clearArea"), query: toSearchQuery(f, { bbox: null, page: 1 }) });
  if (f.checkIn) suggestions.push({ label: t("removeDates"), query: toSearchQuery(f, { checkIn: null, checkOut: null, page: 1 }) });
  if (activeFilterCount(f))
    suggestions.push({
      label: t("clearFilters"),
      query: toSearchQuery(f, { aimags: [], types: [], amenities: [], priceMin: null, priceMax: null, rating: null, page: 1 }),
    });
  if (f.q) suggestions.push({ label: t("clearQuery"), query: toSearchQuery(f, { q: null, page: 1 }) });

  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <SearchX aria-hidden className="size-6" />
      </span>
      <h2 className="mt-4 text-lg font-semibold">{t("emptyTitle")}</h2>
      <p className="mt-1 max-w-sm text-sm text-muted">{t("emptyBody")}</p>
      {suggestions.length > 0 && (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {suggestions.map((sug) => (
            <Link key={sug.label} href={{ pathname: "/search", query: sug.query }} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {sug.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function Pagination({ filters: f, result, t }: { filters: SearchFilters; result: SearchResponse; t: T }) {
  if (result.pageCount <= 1) return null;
  const page = Math.min(result.page, result.pageCount);
  const link = (p: number) => ({ pathname: "/search" as const, query: toSearchQuery(f, { page: p }) });
  const btn = buttonVariants({ variant: "outline", size: "sm" });
  return (
    <nav aria-label={t("pages")} className="mt-8 flex items-center justify-center gap-3">
      {page > 1 ? (
        <Link href={link(page - 1)} className={btn} rel="prev">
          <ChevronLeft aria-hidden />
          {t("prev")}
        </Link>
      ) : (
        <span className={cn(btn, "pointer-events-none opacity-40")} aria-hidden>
          <ChevronLeft />
          {t("prev")}
        </span>
      )}
      <span className="text-sm text-muted">{t("pageOf", { page, count: result.pageCount })}</span>
      {page < result.pageCount ? (
        <Link href={link(page + 1)} className={btn} rel="next">
          {t("next")}
          <ChevronRight aria-hidden />
        </Link>
      ) : (
        <span className={cn(btn, "pointer-events-none opacity-40")} aria-hidden>
          {t("next")}
          <ChevronRight />
        </span>
      )}
    </nav>
  );
}

function SearchSkeleton() {
  return (
    <div aria-hidden className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="h-14 animate-pulse rounded-2xl bg-surface-muted" />
      <div className="mt-6 grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_minmax(0,0.85fr)]">
        <div className="hidden h-96 animate-pulse rounded-2xl bg-surface-muted lg:block" />
        <div className="grid gap-5 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl bg-surface-muted" />
          ))}
        </div>
        <div className="hidden h-[70vh] animate-pulse rounded-2xl bg-surface-muted xl:block" />
      </div>
    </div>
  );
}
