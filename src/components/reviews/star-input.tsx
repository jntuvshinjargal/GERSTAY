"use client";

import { Star } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A 1–5 star picker built from native radio buttons, so it works with the
 * keyboard (arrow keys), screen readers and plain form posts.
 * `optionLabels[i]` is the accessible name of i+1 stars ("3 stars – good").
 */
export function StarInput({
  name,
  legend,
  optionLabels,
  defaultValue,
  required,
  size = "md",
  error,
}: {
  name: string;
  legend: string;
  optionLabels: string[];
  defaultValue?: number;
  required?: boolean;
  size?: "md" | "lg";
  error?: string | null;
}) {
  const id = useId();
  const [value, setValue] = useState(defaultValue ?? 0);
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className={cn("font-medium", size === "lg" ? "text-base" : "text-sm")}>
        {legend}
        {required && <span aria-hidden className="text-red-600"> *</span>}
      </legend>
      <div className="mt-1.5 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            className="cursor-pointer rounded-md p-0.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/60"
            onMouseEnter={() => setHover(n)}
          >
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => setValue(n)}
              required={required && n === 1}
              className="sr-only"
            />
            <span className="sr-only">{optionLabels[n - 1]}</span>
            <Star
              aria-hidden
              className={cn(
                size === "lg" ? "size-8" : "size-6",
                "transition-colors",
                n <= shown ? "fill-warm text-warm" : "text-border hover:text-warm/60",
              )}
            />
          </label>
        ))}
        <span className="ml-2 min-w-24 text-sm text-muted" aria-hidden>
          {shown ? optionLabels[shown - 1] : ""}
        </span>
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </fieldset>
  );
}
