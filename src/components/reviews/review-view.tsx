import { EyeOff, Flag, Hourglass } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { subRatingKeys } from "@/lib/reviews/rules";
import { cn } from "@/lib/utils";
import type { ReviewRow } from "@/server/queries/reviews";
import { Stars } from "./stars";

/**
 * A review as its author, the host or a moderator sees it: stars, sub-ratings,
 * the text, its moderation state and the host's reply. Server component.
 */
export async function ReviewView({
  review,
  audience,
  pageLocale,
  showProperty = false,
  showReply = true,
}: {
  review: ReviewRow;
  audience: "guest" | "host" | "admin";
  pageLocale: string;
  showProperty?: boolean;
  showReply?: boolean;
}) {
  const [t, format] = await Promise.all([getTranslations("Reviews"), getFormatter()]);
  const date = format.dateTime(new Date(review.createdAt), { dateStyle: "medium", timeZone: "Asia/Ulaanbaatar" });
  const subs = subRatingKeys.filter((k) => review[k] != null);
  const who = audience === "guest" ? t("you") : audience === "admin" ? review.guestName : review.author;

  return (
    <div className="space-y-3" data-review={review.id} data-status={review.status}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars value={review.rating} label={t("ratedOutOf", { rating: review.rating })} />
        <span className="text-sm font-medium">{who}</span>
        <span className="text-sm text-muted">· {date}</span>
        {showProperty && <span className="text-sm text-muted">· {review.propertyName}</span>}
        {audience !== "guest" && <span className="text-xs text-muted">· {review.code}</span>}
      </div>

      {review.status === "pending" && (
        <p className="inline-flex items-center gap-1.5 rounded-lg bg-warm/15 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-warm">
          <Hourglass aria-hidden className="size-3.5" />
          {audience === "guest" ? t("pendingGuest") : t("pendingAdmin")}
        </p>
      )}
      {review.status === "hidden" && (
        <p className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-300">
          <EyeOff aria-hidden className="size-3.5" />
          {t("hiddenBy")}
          {review.moderationNote && <span className="font-normal">— {review.moderationNote}</span>}
        </p>
      )}
      {review.reportReason && audience !== "guest" && (
        <p className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-surface-muted px-2.5 py-1 text-xs font-medium">
          <Flag aria-hidden className="size-3.5" />
          {review.reportedByHost ? t("reportedByHost") : t("flaggedAuto")}: {t(`reasons.${review.reportReason}`)}
          {review.reportNote && <span className="font-normal text-muted">— “{review.reportNote}”</span>}
        </p>
      )}

      {subs.length > 0 && (
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
          {subs.map((k) => (
            <div key={k} className="flex gap-1">
              <dt>{t(`sub.${k}`)}</dt>
              <dd className="font-medium text-foreground">{review[k]}/5</dd>
            </div>
          ))}
        </dl>
      )}
      {review.body ? (
        <p lang={review.locale !== pageLocale ? review.locale : undefined} className={cn("whitespace-pre-line leading-relaxed")}>
          {review.body}
        </p>
      ) : (
        <p className="text-sm italic text-muted">{t("noComment")}</p>
      )}
      {showReply && review.ownerReply && (
        <div className="rounded-xl bg-surface-muted p-3 text-sm" data-testid="host-reply">
          <p className="font-medium">{audience === "host" ? t("yourReply") : t("hostReply")}</p>
          <p className="mt-1 whitespace-pre-line text-muted">{review.ownerReply}</p>
        </div>
      )}
    </div>
  );
}
