"use client";

import { Loader2, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Field, FormAlert, Input, inputClass } from "@/components/ui/field";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { reserveAction, type HoldFormState } from "@/server/actions/bookings";

export function ReserveForm({
  hidden,
  defaults,
  holdMinutes,
}: {
  hidden: { propertyId: string; roomTypeId: string; checkIn: string; checkOut: string; guests: number };
  defaults: { name: string; email: string };
  holdMinutes: number;
}) {
  const t = useTranslations("Booking");
  const [state, action, pending] = useActionState<HoldFormState, FormData>(reserveAction, {});
  const fieldError = (k: keyof NonNullable<HoldFormState["fields"]>) => (state.fields?.[k] ? t("fieldInvalid") : null);

  return (
    <form action={action} className="space-y-5" noValidate={false}>
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={String(v)} />
      ))}
      {state.error && <FormAlert>{t(`errors.${state.error}`)}</FormAlert>}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("name")} htmlFor="name" error={fieldError("name")}>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={120}
            defaultValue={state.values?.name ?? defaults.name}
            aria-invalid={!!state.fields?.name}
          />
        </Field>
        <Field label={t("email")} htmlFor="email" error={fieldError("email")}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={200}
            defaultValue={state.values?.email ?? defaults.email}
            aria-invalid={!!state.fields?.email}
          />
        </Field>
      </div>
      <Field label={t("phone")} htmlFor="phone" hint={t("phoneHint")} error={fieldError("phone")}>
        <Input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          maxLength={40}
          pattern="[+\d\s\(\)\-]*"
          defaultValue={state.values?.phone}
          aria-invalid={!!state.fields?.phone}
        />
      </Field>
      <Field label={t("requests")} htmlFor="requests" hint={t("requestsHint")} error={fieldError("requests")}>
        <textarea
          id="requests"
          name="requests"
          rows={3}
          maxLength={500}
          className={cn(inputClass, "h-auto py-2.5")}
          defaultValue={state.values?.requests}
          aria-invalid={!!state.fields?.requests}
        />
      </Field>

      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ variant: "accent", size: "lg" }), "w-full sm:w-auto")}
      >
        {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Lock aria-hidden className="size-4" />}
        {t("continue")}
      </button>
      <p className="text-xs text-muted">{t("holdNote", { minutes: holdMinutes })}</p>
    </form>
  );
}
