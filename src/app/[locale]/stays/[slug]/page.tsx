import {
  BadgeCheck,
  BedDouble,
  CalendarDays,
  Car,
  Check,
  ChevronRight,
  Clock,
  Coffee,
  Eye,
  Flame,
  Footprints,
  Map as MapIcon,
  MapPin,
  Plane,
  ShieldCheck,
  Shirt,
  ShowerHead,
  Star,
  Sun,
  SunMedium,
  Thermometer,
  Users,
  Utensils,
  Waves,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { PropertyCover } from "@/components/property/cover";
import { FavoriteButton } from "@/components/stay/favorite-button";
import { SpotIcon } from "@/components/explore/spot-icon";
import { StayGallery } from "@/components/stay/gallery";
import { WeatherCard, WeatherSkeleton } from "@/components/weather/weather-card";
import { StayMapLazy } from "@/components/stay/stay-map-lazy";
import { buttonVariants } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { isAimagCode } from "@/lib/aimags";
import { formatMnt, formatStayRange } from "@/lib/format";
import { todayInMongolia } from "@/lib/listing/dates";
import { MAX_GUESTS, parseSearchParams } from "@/lib/search/params";
import { cn } from "@/lib/utils";
import { getCurrentUser } from "@/server/auth/session";
import { getMonthNames } from "@/server/queries/format";
import {
  getNearbySpots,
  getRoomQuotes,
  getStay,
  getStayReviews,
  isFavorite,
  type RoomQuote,
  type StayDetail,
} from "@/server/queries/stay";

type Props = PageProps<"/[locale]/stays/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, locale } = await params;
  const stay = await getStay(slug, locale as Locale, null);
  if (!stay) return { title: (await getTranslations("NotFound"))("title") };
  return {
    title: stay.text.name,
    description: stay.text.shortDescription ?? undefined,
    openGraph: {
      title: stay.text.name,
      description: stay.text.shortDescription ?? undefined,
      images: stay.images[0]?.url,
    },
  };
}

// Availability, prices and the viewer's own state (favorite, host preview)
// are all request-time, so the page streams inside one <Suspense>.
export default function StayPage(props: Props) {
  return (
    <Suspense fallback={<StaySkeleton />}>
      <StayContent {...props} />
    </Suspense>
  );
}

const amenityIcons: Record<string, LucideIcon> = {
  wifi: Wifi,
  "shower-head": ShowerHead,
  coffee: Coffee,
  utensils: Utensils,
  car: Car,
  flame: Flame,
  waves: Waves,
  footprints: Footprints,
  sun: Sun,
  map: MapIcon,
  thermometer: Thermometer,
  "sun-medium": SunMedium,
  plane: Plane,
  shirt: Shirt,
  users: Users,
};

async function StayContent({ params, searchParams }: Props) {
  const [{ slug, locale: rawLocale }, raw, viewer] = await Promise.all([params, searchParams, getCurrentUser()]);
  const locale = rawLocale as Locale;
  const stay = await getStay(slug, locale, viewer);
  if (!stay) notFound();

  const today = todayInMongolia();
  const f = parseSearchParams(raw, today);
  const dated = !!(f.checkIn && f.checkOut && f.nights);

  const [t, format, types, aimags, policy, monthNames, reviews, spots, quotes, favorite] = await Promise.all([
    getTranslations("Stay"),
    getFormatter(),
    getTranslations("PropertyType"),
    getTranslations("Aimag"),
    getTranslations("Listing.policy"),
    getMonthNames(),
    getStayReviews(stay.id),
    getNearbySpots(stay.id, locale),
    dated ? getRoomQuotes(stay.id, f.checkIn!, f.checkOut!, f.nights!, f.guests) : Promise.resolve(null),
    viewer ? isFavorite(viewer.id, stay.id) : Promise.resolve(false),
  ]);
  const categories = await getTranslations("SpotCategory");
  const bedT = await getTranslations("Listing.rooms.bed");

  const aimagName = stay.aimag && isAimagCode(stay.aimag) ? aimags(stay.aimag) : stay.aimag;
  const place = [stay.soum ?? stay.city, aimagName].filter(Boolean).join(", ");
  const textLang = stay.text.locale !== locale ? stay.text.locale : undefined;
  const rating = (n: number) => format.number(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const quoteFor = new Map((quotes ?? []).map((q) => [q.roomId, q]));
  const bestQuote = quotes?.filter((q) => q.status === "available").sort((a, b) => a.totalMnt - b.totalMnt)[0];
  const season =
    stay.seasonStartMonth && stay.seasonEndMonth
      ? t("season", {
          from: monthNames[stay.seasonStartMonth - 1]!,
          to: monthNames[stay.seasonEndMonth - 1]!,
        })
      : t("yearRound");
  const range = dated ? formatStayRange(format, f.checkIn!, f.checkOut!) : null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": stay.type === "hotel" ? "Hotel" : stay.type === "hostel" ? "Hostel" : "LodgingBusiness",
    name: stay.text.name,
    description: stay.text.shortDescription ?? undefined,
    address: {
      "@type": "PostalAddress",
      addressRegion: aimagName ?? undefined,
      addressLocality: stay.soum ?? stay.city ?? undefined,
      addressCountry: "MN",
    },
    geo: { "@type": "GeoCoordinates", latitude: stay.lat, longitude: stay.lng },
    image: stay.images.map((i) => i.url),
    checkinTime: stay.checkInTime,
    checkoutTime: stay.checkOutTime,
    priceRange: stay.rooms.length ? `₮${Math.min(...stay.rooms.map((r) => r.basePriceMnt))}+` : undefined,
    aggregateRating:
      stay.avgRating != null && stay.reviewCount > 0
        ? {
            "@type": "AggregateRating",
            ratingValue: stay.avgRating,
            reviewCount: stay.reviewCount,
            bestRating: 5,
          }
        : undefined,
  };

  return (
    <article className="mx-auto max-w-7xl px-4 pb-20 pt-6 sm:px-6 lg:px-8">
      {!stay.isPreview && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
          }}
        />
      )}

      {stay.isPreview && (
        <div
          role="status"
          className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warm/50 bg-warm/10 px-4 py-3 text-sm"
        >
          <Eye aria-hidden className="size-4 shrink-0" />
          <span className="flex-1">{t("preview", { status: t(`status.${stay.status}`) })}</span>
          <Link href={`/owner/properties/${stay.id}`} className="font-medium text-primary hover:underline">
            {t("editListing")}
          </Link>
        </div>
      )}

      <nav aria-label={t("breadcrumb")} className="flex flex-wrap items-center gap-1 text-sm text-muted">
        <Link href="/search" className="hover:text-foreground">
          {t("allStays")}
        </Link>
        {stay.aimag && isAimagCode(stay.aimag) && (
          <>
            <ChevronRight aria-hidden className="size-3.5" />
            <Link href={{ pathname: "/search", query: { aimag: stay.aimag } }} className="hover:text-foreground">
              {aimagName}
            </Link>
          </>
        )}
      </nav>

      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 lang={textLang} className="text-3xl font-bold tracking-tight sm:text-4xl">
            {stay.text.name}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-medium text-primary">{types(stay.type)}</span>
            {stay.starRating && (
              <span aria-label={t("stars", { count: stay.starRating })} className="inline-flex">
                {Array.from({ length: stay.starRating }, (_, i) => (
                  <Star key={i} aria-hidden className="size-3.5 fill-warm text-warm" />
                ))}
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Star aria-hidden className="size-4 fill-warm text-warm" />
              {stay.avgRating != null ? rating(stay.avgRating) : t("newListing")}
              {stay.reviewCount > 0 && (
                <a href="#reviews" className="font-normal text-muted underline-offset-2 hover:underline">
                  ({t("reviewCount", { count: stay.reviewCount })})
                </a>
              )}
            </span>
            {place && (
              <span className="inline-flex items-center gap-1">
                <MapPin aria-hidden className="size-4" />
                {place}
              </span>
            )}
          </p>
        </div>
        {!stay.isPreview && (
          <FavoriteButton
            propertyId={stay.id}
            initial={favorite}
            signedIn={!!viewer}
            returnTo={`/stays/${stay.slug}`}
            labels={{ save: t("save"), saved: t("saved") }}
          />
        )}
      </header>

      <div className="mt-6">
        {stay.images.length ? (
          <StayGallery
            photos={stay.images.map((img, i) => ({
              id: img.id,
              url: img.url,
              alt: img.alt ?? t("photoAlt", { name: stay.text.name, n: i + 1 }),
            }))}
            labels={{
              showAll: t("showAllPhotos", { count: stay.images.length }),
              close: t("close"),
              prev: t("prevPhoto"),
              next: t("nextPhoto"),
              counter: stay.images.map((_, i) => t("photoCounter", { n: i + 1, count: stay.images.length })),
            }}
          />
        ) : (
          <PropertyCover
            type={stay.type}
            url={null}
            alt=""
            sizes="100vw"
            className="h-56 rounded-2xl sm:h-80"
            iconClassName="size-40"
          />
        )}
      </div>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-10">
          <Section title={t("about")}>
            {stay.text.shortDescription && (
              <p lang={textLang} className="text-lg leading-relaxed">
                {stay.text.shortDescription}
              </p>
            )}
            {stay.text.description && stay.text.description !== stay.text.shortDescription && (
              <p lang={textLang} className="mt-3 whitespace-pre-line leading-relaxed text-muted">
                {stay.text.description}
              </p>
            )}
            {textLang && <p className="mt-3 text-xs text-muted">{t("writtenIn", { language: t(`languages.${textLang}`) })}</p>}
          </Section>

          {stay.amenities.length > 0 && (
            <Section title={t("amenities")}>
              <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {stay.amenities.map((a) => {
                  const Icon = (a.icon && amenityIcons[a.icon]) || Check;
                  return (
                    <li key={a.code} className="flex items-center gap-3">
                      <Icon aria-hidden className="size-5 text-primary" />
                      {a.label}
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}

          <Section title={t("rooms")} id="rooms">
            {range && <p className="-mt-2 mb-4 text-sm text-muted">{t("roomsFor", { dates: range, guests: f.guests })}</p>}
            {stay.rooms.length ? (
              <ul className="space-y-4">
                {stay.rooms.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    quote={quoteFor.get(room.id)}
                    reserveHref={
                      dated && !stay.isPreview ? bookHref(stay.slug, room.id, f.checkIn!, f.checkOut!, f.guests) : undefined
                    }
                    nights={f.nights}
                    guests={f.guests}
                    beds={room.beds.map((b) => `${b.count} × ${bedT(b.type as "single")}`).join(" · ")}
                    t={t}
                    money={(n) => formatMnt(format, n)}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-muted">{t("noRooms")}</p>
            )}
          </Section>

          <Section title={t("policies")}>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact icon={Clock} label={t("checkIn")} value={t("fromTime", { time: stay.checkInTime })} />
              <Fact icon={Clock} label={t("checkOut")} value={t("untilTime", { time: stay.checkOutTime })} />
              <Fact icon={CalendarDays} label={t("open")} value={season} />
              <Fact
                icon={ShieldCheck}
                label={t("cancellation")}
                value={`${policy(`${stay.cancellationPolicy}.title`)}: ${policy(`${stay.cancellationPolicy}.body`)}`}
              />
            </dl>
            {stay.text.houseRules && (
              <div className="mt-6">
                <h3 className="font-semibold">{t("houseRules")}</h3>
                <p lang={textLang} className="mt-2 whitespace-pre-line text-muted">
                  {stay.text.houseRules}
                </p>
              </div>
            )}
          </Section>

          <Section title={t("location")} id="location">
            {(stay.addressLine || place) && <p className="-mt-2 mb-4 text-muted">{stay.addressLine ?? place}</p>}
            <div className="h-80">
              <StayMapLazy
                lat={stay.lat}
                lng={stay.lng}
                name={stay.text.name}
                spots={spots.map((s) => ({
                  id: s.id,
                  name: s.name,
                  lat: s.lat,
                  lng: s.lng,
                }))}
                labels={{
                  region: t("mapLabel"),
                  unavailable: t("mapUnavailable"),
                }}
              />
            </div>
            <a
              href={`https://www.openstreetmap.org/?mlat=${stay.lat}&mlon=${stay.lng}#map=12/${stay.lat}/${stay.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              <MapIcon aria-hidden className="size-4" />
              {t("openMap")}
            </a>
            {spots.length > 0 && (
              <div className="mt-6">
                <h3 className="font-semibold">{t("nearby")}</h3>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                  {spots.map((s) => {
                    return (
                      <li key={s.id} className="flex gap-3 rounded-xl border border-border bg-surface p-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary/15 text-secondary">
                          <SpotIcon category={s.category} className="size-5" />
                        </span>
                        <div className="min-w-0">
                          <p lang={s.locale !== locale ? s.locale : undefined} className="font-medium">
                            {s.name}
                          </p>
                          <p className="text-sm text-muted">
                            {categories(s.category as "lake")} ·{" "}
                            {t("distance", {
                              km: format.number(Math.round(s.distanceKm)),
                            })}
                            {s.bestSeason && <> · {t("bestSeason", { season: s.bestSeason })}</>}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <Suspense fallback={<WeatherSkeleton className="mt-6" />}>
              <WeatherCard lat={stay.lat} lng={stay.lng} title={t("weather")} className="mt-6" />
            </Suspense>
          </Section>

          <Section title={t("reviews")} id="reviews">
            {reviews.items.length ? (
              <>
                <div className="mb-6 flex flex-wrap items-center gap-x-8 gap-y-4">
                  <p className="flex items-center gap-2 text-2xl font-bold">
                    <Star aria-hidden className="size-6 fill-warm text-warm" />
                    {stay.avgRating != null && rating(stay.avgRating)}
                    <span className="text-base font-normal text-muted">{t("reviewCount", { count: stay.reviewCount })}</span>
                  </p>
                  <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
                    {(["cleanliness", "location", "value", "hospitality"] as const).map((k) =>
                      reviews.summary[k] != null ? (
                        <div key={k}>
                          <dt className="text-muted">{t(`subratings.${k}`)}</dt>
                          <dd className="mt-1 flex items-center gap-2 font-medium">
                            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                              <span
                                className="block h-full rounded-full bg-primary"
                                style={{
                                  width: `${(reviews.summary[k]! / 5) * 100}%`,
                                }}
                              />
                            </span>
                            {rating(reviews.summary[k]!)}
                          </dd>
                        </div>
                      ) : null,
                    )}
                  </dl>
                </div>
                <ul className="grid gap-6 sm:grid-cols-2">
                  {reviews.items.map((r) => (
                    <li key={r.id} className="space-y-2">
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden
                          className="flex size-10 items-center justify-center rounded-full bg-twilight font-semibold text-white"
                        >
                          {r.author.charAt(0)}
                        </span>
                        <div>
                          <p className="font-medium">{r.author}</p>
                          <p className="text-xs text-muted">
                            {format.dateTime(new Date(`${r.createdAt}T00:00:00Z`), {
                              month: "long",
                              year: "numeric",
                              timeZone: "UTC",
                            })}
                          </p>
                        </div>
                        <span
                          className="ml-auto inline-flex items-center gap-1 text-sm font-medium"
                          aria-label={t("ratedOutOf", { rating: r.rating })}
                        >
                          <Star aria-hidden className="size-4 fill-warm text-warm" />
                          {r.rating}
                        </span>
                      </div>
                      {r.body && (
                        <p lang={r.locale !== locale ? r.locale : undefined} className="leading-relaxed text-muted">
                          {r.body}
                        </p>
                      )}
                      {r.ownerReply && (
                        <div className="rounded-xl bg-surface-muted p-3 text-sm">
                          <p className="font-medium">{t("hostReply")}</p>
                          <p className="mt-1 text-muted">{r.ownerReply}</p>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-muted">{t("noReviews")}</p>
            )}
          </Section>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-soft">
            {bestQuote ? (
              <p>
                <span className="text-2xl font-bold">{formatMnt(format, bestQuote.totalMnt)}</span>{" "}
                <span className="text-muted">{t("totalNights", { nights: f.nights! })}</span>
              </p>
            ) : stay.rooms.length ? (
              <p>
                <span className="text-muted">{t("from")}</span>{" "}
                <span className="text-2xl font-bold">
                  {formatMnt(format, Math.min(...stay.rooms.map((r) => r.basePriceMnt)))}
                </span>{" "}
                <span className="text-muted">{t("perNight")}</span>
              </p>
            ) : null}

            <Form action={`/${locale}/stays/${stay.slug}`} scroll={false} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold">
                  {t("checkIn")}
                  <input
                    type="date"
                    name="checkIn"
                    min={today}
                    defaultValue={f.checkIn ?? ""}
                    className={cn(inputClass, "mt-1 h-10 px-2.5")}
                  />
                </label>
                <label className="text-xs font-semibold">
                  {t("checkOut")}
                  <input
                    type="date"
                    name="checkOut"
                    min={today}
                    defaultValue={f.checkOut ?? ""}
                    className={cn(inputClass, "mt-1 h-10 px-2.5")}
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold">
                {t("guests")}
                <input
                  type="number"
                  name="guests"
                  min={1}
                  max={MAX_GUESTS}
                  defaultValue={f.guests}
                  inputMode="numeric"
                  className={cn(inputClass, "mt-1 h-10")}
                />
              </label>
              <button type="submit" className={cn(buttonVariants({ variant: "outline" }), "w-full")}>
                {t("checkAvailability")}
              </button>
            </Form>

            {f.dateIssue && (
              <p role="alert" className="mt-3 rounded-lg bg-warm/15 px-3 py-2 text-sm">
                {t(`dateIssue.${f.dateIssue}`)}
              </p>
            )}
            {dated && !bestQuote && stay.rooms.length > 0 && (
              <p role="status" className="mt-3 rounded-lg bg-surface-muted px-3 py-2 text-sm">
                {t("noneAvailable")}
              </p>
            )}

            {bestQuote && !stay.isPreview ? (
              <Link
                href={bookHref(stay.slug, bestQuote.roomId, f.checkIn!, f.checkOut!, f.guests)}
                className={cn(buttonVariants({ variant: "accent", size: "lg" }), "mt-4 w-full")}
                data-testid="reserve-best"
              >
                {t("reserve")}
              </Link>
            ) : (
              <>
                <button type="button" disabled className={cn(buttonVariants({ variant: "accent", size: "lg" }), "mt-4 w-full")}>
                  {t("reserve")}
                </button>
                {!dated && <p className="mt-2 text-center text-xs text-muted">{t("pickDatesToReserve")}</p>}
              </>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5">
            <p className="text-sm text-muted">{t("hostedBy")}</p>
            <p className="mt-1 flex items-center gap-1.5 font-semibold">
              {stay.host.name}
              {stay.host.verified && <BadgeCheck aria-label={t("verifiedHost")} className="size-4 text-primary" />}
            </p>
            <p className="mt-1 text-sm text-muted">
              {t("hostSince", { year: stay.host.since.slice(0, 4) })} · {t("hostListings", { count: stay.host.listings })}
            </p>
          </div>
        </aside>
      </div>
    </article>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"Stay">>>;

function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id ? `${id}-title` : undefined}
      id={id}
      className="scroll-mt-24 border-t border-border pt-8 first:border-0 first:pt-0"
    >
      <h2 id={id ? `${id}-title` : undefined} className="mb-4 text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Fact({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
      <div>
        <dt className="font-medium">{label}</dt>
        <dd className="text-sm text-muted">{value}</dd>
      </div>
    </div>
  );
}

const bookHref = (slug: string, room: string, checkIn: string, checkOut: string, guests: number) =>
  `/book/${slug}?${new URLSearchParams({ room, checkIn, checkOut, guests: String(guests) })}`;

function RoomCard({
  room,
  quote,
  reserveHref,
  nights,
  guests,
  beds,
  t,
  money,
}: {
  room: StayDetail["rooms"][number];
  quote: RoomQuote | undefined;
  reserveHref?: string;
  nights: number | null;
  guests: number;
  beds: string;
  t: T;
  money: (n: number) => string;
}) {
  const available = quote?.status === "available";
  return (
    <li
      data-room={room.id}
      data-status={quote?.status ?? "undated"}
      className={cn(
        "flex flex-col gap-4 rounded-2xl border bg-surface p-5 sm:flex-row sm:items-center",
        available ? "border-primary/40" : "border-border",
      )}
    >
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold">{room.name}</h3>
        {room.description && <p className="mt-1 text-sm text-muted">{room.description}</p>}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Users aria-hidden className="size-4" />
            {t("upTo", { count: room.maxGuests })}
          </span>
          {beds && (
            <span className="inline-flex items-center gap-1.5">
              <BedDouble aria-hidden className="size-4" />
              {beds}
            </span>
          )}
          {room.minNights > 1 && <span>{t("minNights", { count: room.minNights })}</span>}
        </p>
      </div>
      <div className="shrink-0 sm:text-right">
        {quote && nights ? (
          available ? (
            <>
              <p className="text-lg font-bold">{money(quote.totalMnt)}</p>
              <p className="text-sm text-muted">{t("totalNights", { nights })}</p>
              {quote.unitsNeeded > 1 && (
                <p className="text-xs text-muted">{t("unitsFor", { units: quote.unitsNeeded, guests })}</p>
              )}
              {quote.unitsLeft - quote.unitsNeeded < 3 && (
                <p className="mt-1 text-xs font-medium text-accent">{t("unitsLeft", { count: quote.unitsLeft })}</p>
              )}
              {reserveHref && (
                <Link href={reserveHref} className={cn(buttonVariants({ variant: "primary", size: "sm" }), "mt-3")}>
                  {t("reserveRoom")}
                </Link>
              )}
            </>
          ) : (
            <p className="max-w-56 text-sm font-medium text-muted">
              {t(`quote.${quote.status}`, {
                nights: room.minNights,
                guests: room.maxGuests,
              })}
            </p>
          )
        ) : (
          <p>
            <span className="text-lg font-bold">{money(room.basePriceMnt)}</span>{" "}
            <span className="text-sm text-muted">{t("perNight")}</span>
          </p>
        )}
      </div>
    </li>
  );
}

function StaySkeleton() {
  return (
    <div aria-hidden className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
      <div className="h-4 w-40 animate-pulse rounded bg-surface-muted" />
      <div className="mt-4 h-10 w-2/3 animate-pulse rounded-lg bg-surface-muted" />
      <div className="mt-6 h-64 animate-pulse rounded-2xl bg-surface-muted sm:h-96" />
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <div className="h-5 w-full animate-pulse rounded bg-surface-muted" />
          <div className="h-5 w-5/6 animate-pulse rounded bg-surface-muted" />
          <div className="h-40 animate-pulse rounded-2xl bg-surface-muted" />
        </div>
        <div className="h-80 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    </div>
  );
}
