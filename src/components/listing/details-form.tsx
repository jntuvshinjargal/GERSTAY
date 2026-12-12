"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field, Input } from "@/components/ui/field";
import { cancellationPolicies, LIMITS, propertyTypes } from "@/lib/listing/schemas";
import { updateDetails } from "@/server/actions/listings";
import type { Amenity, EditorListing } from "@/server/queries/listings";
import { FormFooter, FormSection, Select, useFieldErrorText, useFormAction } from "./form-bits";

const months = Array.from({ length: 12 }, (_, i) => i + 1);

export type Option = { value: string; label: string };

/**
 * Month names and aimag options are formatted on the server: browsers ship
 * uneven Intl data (some have no Mongolian), and the markup must hydrate
 * identically.
 */
export function DetailsForm({
  listing,
  amenities,
  monthNames,
  aimagOptions,
}: {
  listing: EditorListing;
  amenities: Amenity[];
  monthNames: string[];
  aimagOptions: Option[];
}) {
  const t = useTranslations("Listing");
  const types = useTranslations("PropertyType");
  const action = updateDetails.bind(null, listing.id);
  const { state, pending, dispatch, onSubmit, fieldError } = useFormAction(action);
  const err = useFieldErrorText();
  const [seasonal, setSeasonal] = useState(listing.seasonStartMonth != null);
  const [coords, setCoords] = useState({ lat: String(listing.lat), lng: String(listing.lng) });

  const monthName = (m: number) => monthNames[m - 1];
  const invalid = (name: string) => ({
    "aria-invalid": !!fieldError(name),
    "aria-describedby": fieldError(name) ? `${name}-error` : undefined,
  });
  const lat = Number(coords.lat);
  const lng = Number(coords.lng);
  const mapHref =
    Number.isFinite(lat) && Number.isFinite(lng)
      ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=14/${lat}/${lng}`
      : null;

  return (
    <form action={dispatch} onSubmit={onSubmit} noValidate className="space-y-8">
      <FormSection title={t("details.basics")}>
        <Field label={t("details.type")} htmlFor="type" error={err(fieldError("type"))}>
          <Select id="type" name="type" defaultValue={listing.type} {...invalid("type")}>
            {propertyTypes.map((type) => (
              <option key={type} value={type}>
                {types(type)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("details.stars")} htmlFor="starRating" error={err(fieldError("starRating"))}>
          <Select id="starRating" name="starRating" defaultValue={listing.starRating ?? ""} {...invalid("starRating")}>
            <option value="">{t("details.starsNone")}</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {t("details.starsValue", { count: n })}
              </option>
            ))}
          </Select>
        </Field>
      </FormSection>

      <FormSection title={t("details.location")} description={t("details.locationHint")}>
        <Field label={t("details.aimag")} htmlFor="aimag" error={err(fieldError("aimag"))}>
          <Select id="aimag" name="aimag" defaultValue={listing.aimag ?? ""} {...invalid("aimag")}>
            {aimagOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("details.soum")} htmlFor="soum" error={err(fieldError("soum"))}>
          <Input id="soum" name="soum" defaultValue={listing.soum ?? ""} maxLength={LIMITS.place} {...invalid("soum")} />
        </Field>
        <Field label={t("details.city")} htmlFor="city" error={err(fieldError("city"))}>
          <Input id="city" name="city" defaultValue={listing.city ?? ""} maxLength={LIMITS.place} {...invalid("city")} />
        </Field>
        <Field label={t("details.address")} htmlFor="addressLine" error={err(fieldError("addressLine"))}>
          <Input
            id="addressLine"
            name="addressLine"
            defaultValue={listing.addressLine ?? ""}
            maxLength={LIMITS.address}
            {...invalid("addressLine")}
          />
        </Field>
        <Field label={t("details.lat")} htmlFor="lat" error={err(fieldError("lat"))}>
          <Input
            id="lat"
            name="lat"
            inputMode="decimal"
            value={coords.lat}
            onChange={(e) => setCoords((c) => ({ ...c, lat: e.target.value }))}
            {...invalid("lat")}
          />
        </Field>
        <Field
          label={t("details.lng")}
          htmlFor="lng"
          error={err(fieldError("lng"))}
          aside={
            mapHref && (
              <a
                href={mapHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                {t("details.openMap")}
                <ExternalLink aria-hidden className="size-3" />
              </a>
            )
          }
        >
          <Input
            id="lng"
            name="lng"
            inputMode="decimal"
            value={coords.lng}
            onChange={(e) => setCoords((c) => ({ ...c, lng: e.target.value }))}
            {...invalid("lng")}
          />
        </Field>
      </FormSection>

      <FormSection title={t("details.season")} description={t("details.seasonHint")}>
        <label className="flex items-center gap-2.5 text-sm font-medium sm:col-span-2">
          <input
            type="checkbox"
            name="seasonal"
            checked={seasonal}
            onChange={(e) => setSeasonal(e.target.checked)}
            className="size-4 rounded accent-[var(--color-primary)]"
          />
          {t("details.seasonal")}
        </label>
        {seasonal && (
          <>
            <Field label={t("details.seasonStart")} htmlFor="seasonStartMonth" error={err(fieldError("seasonStartMonth"))}>
              <Select
                id="seasonStartMonth"
                name="seasonStartMonth"
                defaultValue={listing.seasonStartMonth ?? 6}
                {...invalid("seasonStartMonth")}
              >
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthName(m)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("details.seasonEnd")} htmlFor="seasonEndMonth" error={err(fieldError("seasonEndMonth"))}>
              <Select id="seasonEndMonth" name="seasonEndMonth" defaultValue={listing.seasonEndMonth ?? 9} {...invalid("seasonEndMonth")}>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthName(m)}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
      </FormSection>

      <FormSection title={t("details.policies")}>
        <Field label={t("details.checkIn")} htmlFor="checkInTime" error={err(fieldError("checkInTime"))}>
          <Input id="checkInTime" name="checkInTime" type="time" defaultValue={listing.checkInTime} {...invalid("checkInTime")} />
        </Field>
        <Field label={t("details.checkOut")} htmlFor="checkOutTime" error={err(fieldError("checkOutTime"))}>
          <Input id="checkOutTime" name="checkOutTime" type="time" defaultValue={listing.checkOutTime} {...invalid("checkOutTime")} />
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-medium">{t("details.cancellation")}</legend>
          <div className="mt-2 space-y-2">
            {cancellationPolicies.map((p) => (
              <label
                key={p}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-border px-3.5 py-3 text-sm transition-colors hover:border-primary/40 has-[:checked]:border-primary has-[:checked]:bg-primary/8"
              >
                <input
                  type="radio"
                  name="cancellationPolicy"
                  value={p}
                  defaultChecked={listing.cancellationPolicy === p}
                  className="mt-0.5 accent-[var(--color-primary)]"
                />
                <span>
                  <span className="font-medium">{t(`policy.${p}.title`)}</span>
                  <span className="block text-muted">{t(`policy.${p}.body`)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </FormSection>

      <FormSection title={t("details.amenities")}>
        <fieldset className="sm:col-span-2">
          <legend className="sr-only">{t("details.amenities")}</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {amenities.map((a) => (
              <label
                key={a.id}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-sm transition-colors hover:border-primary/40 has-[:checked]:border-primary/60 has-[:checked]:bg-primary/8"
              >
                <input
                  type="checkbox"
                  name="amenityIds"
                  value={a.id}
                  defaultChecked={listing.amenityIds.includes(a.id)}
                  className="size-4 accent-[var(--color-primary)]"
                />
                {a.label}
              </label>
            ))}
          </div>
        </fieldset>
      </FormSection>

      <div className="border-t border-border pt-6">
        <FormFooter state={state} pending={pending} label={t("details.save")} />
      </div>
    </form>
  );
}
