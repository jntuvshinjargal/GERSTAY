"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { cancelTripAction, hostCancelAction } from "@/server/actions/bookings";

/** Two-step cancel ("Cancel booking" → "Are you sure?") for guests and hosts. Labels come preformatted from the server. */
export function CancelBookingButton({
  code,
  as,
  labels,
}: {
  code: string;
  as: "guest" | "host";
  labels: { button: string; confirm: string; sure: string; keep: string; errors: Record<"notFound" | "notCancellable" | "tooLate", string> };
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = () =>
    start(async () => {
      const result = await (as === "guest" ? cancelTripAction(code) : hostCancelAction(code));
      if (!result.ok) {
        setError(labels.errors[result.error]);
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
            className={cn(buttonVariants({ variant: "primary", size: "sm" }), "bg-red-600 text-white hover:bg-red-700 dark:hover:bg-red-700")}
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
