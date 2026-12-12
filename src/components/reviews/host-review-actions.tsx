"use client";

import { Flag, Loader2, MessageSquareReply } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button";
import { FormAlert, inputClass } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { hostReportReasons, MAX_NOTE, MAX_REPLY } from "@/lib/reviews/rules";
import { cn } from "@/lib/utils";
import { replyAction, reportAction } from "@/server/actions/reviews";

/** Reply (add, edit, remove) and report controls under one review on the host's reviews page. */
export function HostReviewActions({
  reviewId,
  reply,
  canReply,
  canReport,
}: {
  reviewId: string;
  reply: string | null;
  canReply: boolean;
  canReport: boolean;
}) {
  const t = useTranslations("Reviews");
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "reply" | "report">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const result = await fn();
      if (!result.ok) {
        setError(t(`hostErrors.${result.error}` as "hostErrors.notFound"));
        return;
      }
      setMode("idle");
      router.refresh();
    });

  if (mode === "reply") {
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const body = String(new FormData(e.currentTarget).get("reply") ?? "");
          run(() => replyAction(reviewId, body));
        }}
      >
        {error && <FormAlert>{error}</FormAlert>}
        <label htmlFor={`reply-${reviewId}`} className="text-sm font-medium">
          {t("replyLabel")}
        </label>
        <textarea
          id={`reply-${reviewId}`}
          name="reply"
          rows={4}
          required
          maxLength={MAX_REPLY}
          defaultValue={reply ?? ""}
          className={cn(inputClass, "h-auto py-2.5")}
        />
        <p className="text-xs text-muted">{t("replyHint")}</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={pending} className={buttonVariants({ variant: "primary", size: "sm" })}>
            {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
            {t("publishReply")}
          </button>
          {reply && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => replyAction(reviewId, ""))}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              {t("removeReply")}
            </button>
          )}
          <button type="button" onClick={() => setMode("idle")} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            {t("cancel")}
          </button>
        </div>
      </form>
    );
  }

  if (mode === "report") {
    return (
      <form
        className="space-y-3 rounded-xl border border-border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(() => reportAction(reviewId, String(f.get("reason") ?? ""), String(f.get("note") ?? "")));
        }}
      >
        {error && <FormAlert>{error}</FormAlert>}
        <fieldset>
          <legend className="text-sm font-medium">{t("reportTitle")}</legend>
          <p className="mt-0.5 text-xs text-muted">{t("reportHint")}</p>
          <div className="mt-2 space-y-1.5">
            {hostReportReasons.map((r, i) => (
              <label key={r} className="flex items-center gap-2 text-sm">
                <input type="radio" name="reason" value={r} required defaultChecked={i === 0} className="accent-[var(--primary)]" />
                {t(`reasons.${r}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor={`note-${reviewId}`} className="text-sm font-medium">
            {t("reportNote")}
          </label>
          <textarea id={`note-${reviewId}`} name="note" rows={2} maxLength={MAX_NOTE} className={cn(inputClass, "mt-1 h-auto py-2")} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={pending} className={buttonVariants({ variant: "outline", size: "sm" })}>
            {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
            {t("sendReport")}
          </button>
          <button type="button" onClick={() => setMode("idle")} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            {t("cancel")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {error && <FormAlert>{error}</FormAlert>}
      {canReply && (
        <button type="button" onClick={() => setMode("reply")} className={buttonVariants({ variant: reply ? "ghost" : "primary", size: "sm" })}>
          <MessageSquareReply aria-hidden className="size-4" />
          {reply ? t("editReply") : t("reply")}
        </button>
      )}
      {canReport && (
        <button type="button" onClick={() => setMode("report")} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <Flag aria-hidden className="size-4" />
          {t("report")}
        </button>
      )}
    </div>
  );
}
