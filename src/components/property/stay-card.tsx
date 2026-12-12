import { MapPin, Star } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { isAimagCode } from "@/lib/aimags";
import type { StayCard as StayCardData } from "@/server/queries/stays";
import { PropertyCover } from "./cover";

export type StayCardPrice = { amount: string; unit: string; note?: string };

/**
 * A stay summary. `price` replaces the default "from ₮… / night" line, e.g.
 * with the total for searched dates; `href` can carry the search along.
 */
export function StayCard({
  stay,
  href,
  price,
  meta,
}: {
  stay: StayCardData;
  href?: string;
  price?: StayCardPrice;
  meta?: string;
}) {
  const t = useTranslations("Home");
  const types = useTranslations("PropertyType");
  const rating = useTranslations("Rating");
  const aimags = useTranslations("Aimag");
  const format = useFormatter();

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-soft transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      <PropertyCover
        type={stay.type}
        url={stay.coverUrl}
        alt=""
        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        className="aspect-[16/10]"
      >
        <span className="absolute left-3 top-3 rounded-full bg-black/35 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
          {types(stay.type)}
        </span>
      </PropertyCover>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-semibold leading-snug">
            <Link href={href ?? `/stays/${stay.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
              {stay.name}
            </Link>
          </h3>
          <span className="flex shrink-0 items-center gap-1 text-sm font-medium">
            <Star aria-hidden className="size-4 fill-warm text-warm" />
            {stay.avgRating != null
              ? format.number(stay.avgRating, { maximumFractionDigits: 1, minimumFractionDigits: 1 })
              : rating("new")}
          </span>
        </div>
        {(stay.aimag || meta) && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
            {stay.aimag && <span>{isAimagCode(stay.aimag) ? aimags(stay.aimag) : stay.aimag}</span>}
            {meta && (
              <span className="inline-flex items-center gap-1">
                <MapPin aria-hidden className="size-3.5" />
                {meta}
              </span>
            )}
          </p>
        )}
        {stay.shortDescription && (
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{stay.shortDescription}</p>
        )}
        <div className="mt-auto flex items-end justify-between gap-2 pt-4">
          {price ? (
            <p className="text-sm">
              <span className="text-base font-bold">{price.amount}</span> <span className="text-muted">{price.unit}</span>
              {price.note && <span className="block text-xs text-muted">{price.note}</span>}
            </p>
          ) : (
            stay.minPriceMnt != null && (
              <p className="text-sm">
                <span className="text-base font-bold">
                  {t("priceFrom", {
                    price: format.number(stay.minPriceMnt, {
                      style: "currency",
                      currency: "MNT",
                      currencyDisplay: "narrowSymbol",
                      maximumFractionDigits: 0,
                    }),
                  })}
                </span>{" "}
                <span className="text-muted">{t("perNight")}</span>
              </p>
            )
          )}
          {stay.reviewCount > 0 && (
            <p className="text-xs text-muted">{rating("reviews", { count: stay.reviewCount })}</p>
          )}
        </div>
      </div>
    </article>
  );
}
