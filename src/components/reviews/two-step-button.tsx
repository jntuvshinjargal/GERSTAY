"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * "Do it" → "Are you sure? [Yes] [Keep]" for a Server Action bound to its
 * target. Labels come preformatted; `errors` maps the action's error codes.
 */
export function TwoStepButton({
  action,
  labels,
  errors,
  danger = false,
}: {
  action: () => Promise<{ ok: true } | { ok: false; error: string }>;
  labels: { button: string; sure: string; confirm: string; keep: string };
  errors: Record<string, string>;
  danger?: boolean;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const result = await action();
      if (!result.ok) {
        setError(errors[result.error] ?? errors.default ?? result.error);
        setAsking(false);
        return;
      }
      router.refresh();
    });

  return (
    <div className="space-y-3">
      {error && <FormAlert>{error}</FormAlert>}
      {asking ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium">{labels.sure}</span>
          <button
            type="button"
            onClick={run}
            disabled={pending}
            className={cn(
              buttonVariants({ variant: "primary", size: "sm" }),
              danger && "bg-red-600 text-white hover:bg-red-700 dark:hover:bg-red-700",
            )}
          >
            {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
            {labels.confirm}
          </button>
          <button type="button" onClick={() => setAsking(false)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            {labels.keep}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setAsking(true)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          {labels.button}
        </button>
      )}
    </div>
  );
}
