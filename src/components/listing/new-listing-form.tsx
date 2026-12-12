"use client";

import { useLocale, useTranslations } from "next-intl";
import { Field, Input } from "@/components/ui/field";
import { LIMITS, propertyTypes } from "@/lib/listing/schemas";
import { createListing } from "@/server/actions/listings";
import { cn } from "@/lib/utils";
import { FormFooter, Select, useFieldErrorText, useFormAction } from "./form-bits";
import type { Option } from "./details-form";
import { PropertyTypeIcon } from "./type-icon";

export function NewListingForm({ aimagOptions }: { aimagOptions: Option[] }) {
  const t = useTranslations("Listing.new");
  const types = useTranslations("PropertyType");
  const locale = useLocale();
  const { state, pending, dispatch, onSubmit, fieldError } = useFormAction(createListing);
  const err = useFieldErrorText();

  return (
    <form action={dispatch} onSubmit={onSubmit} noValidate className="space-y-6">
      <input type="hidden" name="locale" value={locale} />
      <fieldset>
        <legend className="text-sm font-medium">{t("type")}</legend>
        <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {propertyTypes.map((type, i) => (
            <label
              key={type}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3 text-sm font-medium transition-colors",
                "hover:border-primary/40 has-[:checked]:border-primary has-[:checked]:bg-primary/8 has-[:checked]:text-primary",
                "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/30",
              )}
            >
              <input type="radio" name="type" value={type} defaultChecked={i === 0} className="sr-only" />
              <PropertyTypeIcon type={type} className="size-5 shrink-0" />
              {types(type)}
            </label>
          ))}
        </div>
      </fieldset>

      <Field label={t("name")} htmlFor="name" hint={t("nameHint")} error={err(fieldError("name"))}>
        <Input
          id="name"
          name="name"
          required
          minLength={2}
          maxLength={LIMITS.name}
          autoComplete="off"
          aria-invalid={!!fieldError("name")}
          aria-describedby={fieldError("name") ? "name-error" : "name-hint"}
        />
      </Field>

      <Field label={t("aimag")} htmlFor="aimag" error={err(fieldError("aimag"))}>
        <Select id="aimag" name="aimag" required defaultValue="" aria-invalid={!!fieldError("aimag")}>
          <option value="" disabled>
            {t("aimagPlaceholder")}
          </option>
          {aimagOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>

      <FormFooter state={state} pending={pending} label={t("submit")} />
    </form>
  );
}
