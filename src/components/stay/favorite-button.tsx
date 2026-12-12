"use client";

import { Heart } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { toggleFavorite } from "@/server/actions/favorites";

const base =
  "inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-medium transition-colors hover:bg-surface-muted";

/** Save / unsave a stay. Signed-out guests are sent to log in and come back. */
export function FavoriteButton({
  propertyId,
  initial,
  signedIn,
  returnTo,
  labels,
}: {
  propertyId: string;
  initial: boolean;
  signedIn: boolean;
  returnTo: string;
  labels: { save: string; saved: string };
}) {
  const [saved, setSaved] = useOptimistic(initial);
  const [, startTransition] = useTransition();

  if (!signedIn) {
    return (
      <Link href={{ pathname: "/login", query: { next: returnTo } }} className={base}>
        <Heart aria-hidden className="size-4" />
        {labels.save}
      </Link>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={saved}
      onClick={() =>
        startTransition(async () => {
          setSaved(!saved);
          await toggleFavorite(propertyId, !saved);
        })
      }
      className={cn(base, saved && "border-accent/60 text-foreground")}
    >
      <Heart aria-hidden className={cn("size-4 transition-colors", saved && "fill-accent text-accent")} />
      {saved ? labels.saved : labels.save}
    </button>
  );
}
