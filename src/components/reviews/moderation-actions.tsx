"use client";

import { Check, EyeOff, Loader2, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button";
import { FormAlert, inputClass } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { MAX_NOTE } from "@/lib/reviews/rules";
import { cn } from "@/lib/utils";
import { moderateAction } from "@/server/actions/reviews";

type Action = "approve" | "hide" | "restore" | "dismiss" | "removeReply";

/**
 * Moderator controls under one review. What is offered follows the review's
 * state; hiding always asks for a note, which the guest and host never see.
 */
export function ModerationActions({
  reviewId,
  status,
  reported,
  hasReply,
}: {
  reviewId: string;
  status: "published" | "pending" | "hidden";
  reported: boolean;
  hasReply: boolean;
}) {
  const t = useTranslations("Reviews.moderation");
  const router = useRouter();
  const [hiding, setHiding] = useState(false);
  const [confirmReply, setConfirmReply] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (action: Action, note = "") =>
    start(async () => {
      setError(null);
      const result = await moderateAction(reviewId, action, note);
      if (!result.ok) {
        setError(t(`errors.${result.error}`));
        return;
      }
      setHiding(false);
      setConfirmReply(false);
      router.refresh();
    });

  if (hiding) {
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run("hide", String(new FormData(e.currentTarget).get("note") ?? "").trim());
        }}
      >
        {error && <FormAlert>{error}</FormAlert>}
        <label htmlFor={`note-${reviewId}`} className="text-sm font-medium">
          {t("noteLabel")}
        </label>
        <textarea
          id={`note-${reviewId}`}
          name="note"
          rows={2}
          required
          maxLength={MAX_NOTE}
          className={cn(inputClass, "h-auto py-2.5")}
        />
        <p className="text-xs text-muted">{t("noteHint")}</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={pending} className={buttonVariants({ variant: "primary", size: "sm" })}>
            {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
            {t("hideConfirm")}
          </button>
          <button type="button" disabled={pending} onClick={() => setHiding(false)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            {t("cancel")}
          </button>
        </div>
      </form>
    );
  }

  const btn = buttonVariants({ variant: "outline", size: "sm" });
  return (
    <div className="space-y-2" data-testid="moderation-actions">
      {error && <FormAlert>{error}</FormAlert>}
      <div className="flex flex-wrap items-center gap-2">
        {status === "pending" && (
          <button type="button" disabled={pending} onClick={() => run("approve")} className={buttonVariants({ variant: "primary", size: "sm" })}>
            <Check aria-hidden className="size-4" />
            {t("approve")}
          </button>
        )}
        {status === "published" && reported && (
          <button type="button" disabled={pending} onClick={() => run("dismiss")} className={btn}>
            <ShieldCheck aria-hidden className="size-4" />
            {t("dismiss")}
          </button>
        )}
        {status !== "hidden" && (
          <button type="button" disabled={pending} onClick={() => setHiding(true)} className={btn}>
            <EyeOff aria-hidden className="size-4" />
            {t("hide")}
          </button>
        )}
        {status === "hidden" && (
          <button type="button" disabled={pending} onClick={() => run("restore")} className={btn}>
            <RotateCcw aria-hidden className="size-4" />
            {t("restore")}
          </button>
        )}
        {hasReply &&
          (confirmReply ? (
            <span className="inline-flex flex-wrap items-center gap-2 text-sm">
              {t("removeReplySure")}
              <button type="button" disabled={pending} onClick={() => run("removeReply")} className={buttonVariants({ variant: "primary", size: "sm" })}>
                {t("removeReplyConfirm")}
              </button>
              <button type="button" disabled={pending} onClick={() => setConfirmReply(false)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                {t("cancel")}
              </button>
            </span>
          ) : (
            <button type="button" disabled={pending} onClick={() => setConfirmReply(true)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              <Trash2 aria-hidden className="size-4" />
              {t("removeReply")}
            </button>
          ))}
        {pending && <Loader2 aria-label={t("working")} className="size-4 animate-spin text-muted" />}
      </div>
    </div>
  );
}
