import { Star } from "lucide-react";
import type { StayReview } from "@/server/queries/stay";

/** One published review with the host's reply. Labels and the date come preformatted from the server. */
export function ReviewCard({
  review,
  date,
  pageLocale,
  labels,
}: {
  review: StayReview;
  date: string;
  pageLocale: string;
  labels: { rated: string; hostReply: string };
}) {
  return (
    <li className="space-y-2" data-review={review.id}>
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-twilight font-semibold text-white">
          {review.author.charAt(0)}
        </span>
        <div>
          <p className="font-medium">{review.author}</p>
          <p className="text-xs text-muted">{date}</p>
        </div>
        <span className="ml-auto inline-flex items-center gap-1 text-sm font-medium" aria-label={labels.rated}>
          <Star aria-hidden className="size-4 fill-warm text-warm" />
          {review.rating}
        </span>
      </div>
      {review.body && (
        <p lang={review.locale !== pageLocale ? review.locale : undefined} className="whitespace-pre-line leading-relaxed text-muted">
          {review.body}
        </p>
      )}
      {review.ownerReply && (
        <div className="rounded-xl bg-surface-muted p-3 text-sm">
          <p className="font-medium">{labels.hostReply}</p>
          <p className="mt-1 whitespace-pre-line text-muted">{review.ownerReply}</p>
        </div>
      )}
    </li>
  );
}
