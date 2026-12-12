import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Read-only star row. `label` is the preformatted accessible text, e.g. "Rated 4 out of 5". */
export function Stars({ value, label, className }: { value: number; label: string; className?: string }) {
  return (
    <span role="img" aria-label={label} className={cn("inline-flex items-center gap-0.5", className)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} aria-hidden className={cn("size-4", i <= value ? "fill-warm text-warm" : "text-border")} />
      ))}
    </span>
  );
}
