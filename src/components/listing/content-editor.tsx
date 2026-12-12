"use client";

import { CircleCheck, CircleDashed } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Field, Input } from "@/components/ui/field";
import { htmlLang, localeLabels } from "@/i18n/routing";
import { contentLocales, LIMITS, type ContentLocale } from "@/lib/listing/schemas";
import { cn } from "@/lib/utils";
import { updateContent } from "@/server/actions/listings";
import type { ListingText } from "@/server/queries/listings";
import { FormFooter, Textarea, useFieldErrorText, useFormAction } from "./form-bits";

/**
 * One tab per language. All three forms stay mounted, so switching tabs never
 * loses unsaved text; each saves on its own.
 */
export function ContentEditor({
  propertyId,
  translations,
  initialLocale,
}: {
  propertyId: string;
  translations: Partial<Record<ContentLocale, ListingText>>;
  initialLocale: ContentLocale;
}) {
  const t = useTranslations("Listing.content");
  const [active, setActive] = useState<ContentLocale>(initialLocale);
  const baseId = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const onKeyDown = (event: KeyboardEvent) => {
    const i = contentLocales.indexOf(active);
    const next =
      event.key === "ArrowRight" ? (i + 1) % 3 : event.key === "ArrowLeft" ? (i + 2) % 3 : event.key === "Home" ? 0 : event.key === "End" ? 2 : -1;
    if (next < 0) return;
    event.preventDefault();
    const locale = contentLocales[next]!;
    setActive(locale);
    tabRefs.current[locale]?.focus();
  };

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label={t("languages")} onKeyDown={onKeyDown} className="flex flex-wrap gap-2">
        {contentLocales.map((locale) => {
          const has = !!translations[locale];
          const selected = active === locale;
          return (
            <button
              key={locale}
              ref={(el) => {
                tabRefs.current[locale] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${locale}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${locale}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(locale)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                selected ? "border-primary bg-primary text-primary-foreground shadow-soft" : "border-border bg-surface hover:bg-surface-muted",
              )}
            >
              {has ? (
                <CircleCheck aria-hidden className={cn("size-4", selected ? "" : "text-emerald-600 dark:text-emerald-400")} />
              ) : (
                <CircleDashed aria-hidden className="size-4 opacity-70" />
              )}
              <span lang={htmlLang[locale]}>{localeLabels[locale].native}</span>
              <span className="sr-only">({has ? t("complete") : t("missing")})</span>
            </button>
          );
        })}
      </div>
      {contentLocales.map((locale) => (
        <div
          key={locale}
          role="tabpanel"
          id={`${baseId}-panel-${locale}`}
          aria-labelledby={`${baseId}-tab-${locale}`}
          hidden={active !== locale}
        >
          <LocaleForm propertyId={propertyId} locale={locale} text={translations[locale]} />
        </div>
      ))}
    </div>
  );
}

function LocaleForm({ propertyId, locale, text }: { propertyId: string; locale: ContentLocale; text?: ListingText }) {
  const t = useTranslations("Listing.content");
  const action = updateContent.bind(null, propertyId, locale);
  const { state, pending, dispatch, onSubmit, fieldError } = useFormAction(action);
  const err = useFieldErrorText();
  const [summary, setSummary] = useState(text?.shortDescription ?? "");
  const id = (name: string) => `${name}-${locale}`;
  const describe = (name: string, hint: boolean) =>
    fieldError(name) ? `${id(name)}-error` : hint ? `${id(name)}-hint` : undefined;

  return (
    <form action={dispatch} onSubmit={onSubmit} noValidate lang={htmlLang[locale]} className="space-y-5">
      <Field label={t("name")} htmlFor={id("name")} error={err(fieldError("name"))}>
        <Input
          id={id("name")}
          name="name"
          defaultValue={text?.name ?? ""}
          maxLength={LIMITS.name}
          aria-invalid={!!fieldError("name")}
          aria-describedby={describe("name", false)}
        />
      </Field>
      <Field
        label={t("shortDescription")}
        htmlFor={id("shortDescription")}
        hint={t("shortDescriptionHint")}
        error={err(fieldError("shortDescription"))}
        aside={
          <span className="text-xs tabular-nums text-muted" aria-hidden>
            {t("chars", { count: summary.length, max: LIMITS.shortDescription })}
          </span>
        }
      >
        <Textarea
          id={id("shortDescription")}
          name="shortDescription"
          rows={2}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          maxLength={LIMITS.shortDescription}
          className="min-h-16"
          aria-invalid={!!fieldError("shortDescription")}
          aria-describedby={describe("shortDescription", true)}
        />
      </Field>
      <Field label={t("description")} htmlFor={id("description")} hint={t("descriptionHint")} error={err(fieldError("description"))}>
        <Textarea
          id={id("description")}
          name="description"
          rows={8}
          defaultValue={text?.description ?? ""}
          maxLength={LIMITS.description}
          aria-invalid={!!fieldError("description")}
          aria-describedby={describe("description", true)}
        />
      </Field>
      <Field label={t("houseRules")} htmlFor={id("houseRules")} hint={t("houseRulesHint")} error={err(fieldError("houseRules"))}>
        <Textarea
          id={id("houseRules")}
          name="houseRules"
          rows={4}
          defaultValue={text?.houseRules ?? ""}
          maxLength={LIMITS.houseRules}
          aria-invalid={!!fieldError("houseRules")}
          aria-describedby={describe("houseRules", true)}
        />
      </Field>
      <FormFooter
        state={state}
        pending={pending}
        label={t("save", { language: localeLabels[locale].native })}
        extra={<p className="text-xs text-muted">{t("clearHint")}</p>}
      />
    </form>
  );
}
