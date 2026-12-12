import type { ReactNode } from "react";
import { Star } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PropertyTypeIcon } from "@/components/listing/type-icon";
import { inputClass } from "@/components/ui/field";
import { Link } from "@/i18n/navigation";
import { propertyTypes } from "@/lib/listing/schemas";
import { ratingOptions, toSearchQuery, type SearchFilters } from "@/lib/search/params";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

const box = "size-4 shrink-0 accent-[var(--color-primary)]";
const row = "flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-muted";

function Group({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={cn("border-t border-border pt-4 first-of-type:border-0 first-of-type:pt-0", className)}>
      <legend className="float-left mb-2 w-full text-sm font-semibold">{title}</legend>
      <div className="clear-left">{children}</div>
    </fieldset>
  );
}

/** Filter controls. They live inside the page's search form (see SearchForm). */
export async function SearchFilterFields({
  filters: f,
  aimags,
  amenities,
  ratingLabels,
}: {
  filters: SearchFilters;
  aimags: Option[];
  amenities: { code: string; label: string }[];
  ratingLabels: Record<string, string>;
}) {
  const t = await getTranslations("SearchPage");
  const types = await getTranslations("PropertyType");
  const cleared = toSearchQuery(f, { aimags: [], types: [], amenities: [], priceMin: null, priceMax: null, rating: null, page: 1 });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="hidden text-base font-semibold lg:block">{t("filters")}</h2>
        <Link href={{ pathname: "/search", query: cleared }} className="text-sm font-medium text-primary hover:underline">
          {t("clearFilters")}
        </Link>
      </div>

      <Group title={t("type")}>
        {propertyTypes.map((type) => (
          <label key={type} className={row}>
            <input type="checkbox" name="type" value={type} defaultChecked={f.types.includes(type)} data-auto className={box} />
            <PropertyTypeIcon type={type} className="size-4 text-muted" />
            {types(type)}
          </label>
        ))}
      </Group>

      <Group title={t("price")}>
        <div className="flex items-center gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t("priceMin")}</span>
            <input
              type="number"
              name="priceMin"
              min={0}
              step={10000}
              inputMode="numeric"
              placeholder={t("priceMin")}
              defaultValue={f.priceMin ?? ""}
              className={cn(inputClass, "h-10")}
            />
          </label>
          <span aria-hidden className="text-muted">
            –
          </span>
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t("priceMax")}</span>
            <input
              type="number"
              name="priceMax"
              min={0}
              step={10000}
              inputMode="numeric"
              placeholder={t("priceMax")}
              defaultValue={f.priceMax ?? ""}
              className={cn(inputClass, "h-10")}
            />
          </label>
        </div>
        <p className="mt-1.5 text-xs text-muted">{t("priceHint")}</p>
        <button
          type="submit"
          className="mt-2 h-9 rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-muted"
        >
          {t("apply")}
        </button>
      </Group>

      <Group title={t("rating")}>
        <label className={row}>
          <input type="radio" name="rating" value="" defaultChecked={f.rating == null} data-auto className={box} />
          {t("ratingAny")}
        </label>
        {ratingOptions.map((r) => (
          <label key={r} className={row}>
            <input type="radio" name="rating" value={r} defaultChecked={f.rating === r} data-auto className={box} />
            <Star aria-hidden className="size-4 fill-warm text-warm" />
            {ratingLabels[r]}
          </label>
        ))}
      </Group>

      <Group title={t("amenities")}>
        {amenities.map((a) => (
          <label key={a.code} className={row}>
            <input
              type="checkbox"
              name="amenity"
              value={a.code}
              defaultChecked={f.amenities.includes(a.code)}
              data-auto
              className={box}
            />
            {a.label}
          </label>
        ))}
      </Group>

      <Group title={t("province")}>
        <div className="max-h-64 overflow-y-auto rounded-xl border border-border bg-surface p-1">
          {aimags.map((a) => (
            <label key={a.value} className={row}>
              <input
                type="checkbox"
                name="aimag"
                value={a.value}
                defaultChecked={(f.aimags as string[]).includes(a.value)}
                data-auto
                className={box}
              />
              {a.label}
            </label>
          ))}
        </div>
      </Group>
    </div>
  );
}
