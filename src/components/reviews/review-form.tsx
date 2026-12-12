"use client";

import { Loader2, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { FormAlert, inputClass } from "@/components/ui/field";
import { buttonVariants } from "@/components/ui/button";
import { MAX_REVIEW_BODY, subRatingKeys } from "@/lib/reviews/rules";
import { cn } from "@/lib/utils";
import { submitReviewAction, type ReviewFormState } from "@/server/actions/reviews";
import { StarInput } from "./star-input";

/** The guest's review of a finished stay: overall stars (required), four optional sub-ratings and a comment. */
export function ReviewForm({ code, deadline }: { code: string; deadline: string }) {
  const t = useTranslations("Reviews");
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(submitReviewAction, {});
  const [length, setLength] = useState(state.values?.body.length ?? 0);
  const stars = [1, 2, 3, 4, 5].map((n) => t(`starLabel.${n}` as "starLabel.1"));
  const num = (v: string | undefined) => (v ? Number(v) || undefined : undefined);

  return (
    <form action={action} className="space-y-6" data-testid="review-form">
      <input type="hidden" name="code" value={code} />
      {state.error && state.error !== "rating" && <FormAlert>{t(`errors.${state.error}`)}</FormAlert>}
      <StarInput
        name="rating"
        legend={t("overall")}
        optionLabels={stars}
        defaultValue={num(state.values?.rating)}
        required
        size="lg"
        error={state.error === "rating" ? t("errors.rating") : null}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        {subRatingKeys.map((k) => (
          <StarInput key={k} name={k} legend={t(`sub.${k}`)} optionLabels={stars} defaultValue={num(state.values?.[k])} />
        ))}
      </div>
      <div>
        <label htmlFor="review-body" className="text-sm font-medium">
          {t("body")}
        </label>
        <p id="review-body-hint" className="mt-0.5 text-xs text-muted">
          {t("bodyHint")}
        </p>
        <textarea
          id="review-body"
          name="body"
          rows={5}
          maxLength={MAX_REVIEW_BODY}
          defaultValue={state.values?.body}
          onChange={(e) => setLength(e.currentTarget.value.length)}
          aria-describedby="review-body-hint review-body-count"
          className={cn(inputClass, "mt-2 h-auto py-2.5")}
        />
        <p id="review-body-count" className="mt-1 text-right text-xs text-muted tabular-nums">
          {length} / {MAX_REVIEW_BODY}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonVariants({ variant: "accent" })}>
          {pending ? <Loader2 aria-hidden className="animate-spin" /> : <Send aria-hidden />}
          {t("submit")}
        </button>
        <p className="text-xs text-muted">{t("deadline", { date: deadline })}</p>
      </div>
      <p className="text-xs text-muted">{t("publicNote")}</p>
    </form>
  );
}
