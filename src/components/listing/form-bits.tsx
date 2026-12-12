"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { startTransition, useActionState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { FormAlert, inputClass } from "@/components/ui/field";
import type { FieldErrors } from "@/lib/listing/schemas";

/** Any action result: ActionResult<T> for every T fits. */
export type FormState = { ok: true } | { ok: false; error: string; fieldErrors?: FieldErrors };
import { cn } from "@/lib/utils";

export const selectClass = cn(inputClass, "appearance-none bg-[length:16px] bg-[right_0.75rem_center] bg-no-repeat pr-9 select-chevron");

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(selectClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(inputClass, "h-auto min-h-24 py-2.5 leading-relaxed", className)} {...props} />;
}

/**
 * useActionState without React's automatic form reset: a failed save keeps
 * what the host typed. The form still posts natively if JS hasn't loaded.
 */
export function useFormAction<T extends FormState>(
  action: (prev: T | null, formData: FormData) => Promise<T>,
) {
  const [state, dispatch, pending] = useActionState<T | null, FormData>(action, null);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => dispatch(formData));
  };
  const fieldError = (name: string) => (state && !state.ok ? state.fieldErrors?.[name] : undefined);
  return { state, pending, dispatch, onSubmit, fieldError };
}

/** Translated field error, or undefined. */
export function useFieldErrorText() {
  const t = useTranslations("Listing.errors");
  return (code: string | undefined) => (code ? t(code as "required") : undefined);
}

/** Submit button + "Saved" / error line under a form. */
export function FormFooter({
  state,
  pending,
  label,
  extra,
}: {
  state: FormState | null;
  pending: boolean;
  label: string;
  extra?: ReactNode;
}) {
  const t = useTranslations("Listing");
  return (
    <div className="space-y-3">
      {state && !state.ok && (
        <FormAlert>{t(`errors.${state.fieldErrors && state.error === "invalid" ? "form" : state.error}` as "errors.form")}</FormAlert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-soft transition-colors hover:bg-primary-strong disabled:opacity-60"
        >
          {pending && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
          {pending ? t("saving") : label}
        </button>
        {state?.ok && !pending && (
          <p role="status" className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-300">
            <Check aria-hidden className="size-4" />
            {t("saved")}
          </p>
        )}
        {extra}
      </div>
    </div>
  );
}

export function FormSection({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-x-8 gap-y-4 border-t border-border pt-6 first-of-type:border-t-0 first-of-type:pt-0 lg:grid-cols-[200px_1fr]">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}
