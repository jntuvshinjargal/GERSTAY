"use client";

import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/listing/schemas";
import { cn } from "@/lib/utils";

export type ActionButton = {
  key: string;
  label: string;
  /** A Server Action, usually bound to the row's id on the server. */
  action: () => Promise<ActionResult>;
  tone?: "primary" | "danger" | "neutral";
  confirm?: string;
  disabled?: boolean;
};

/** A row of moderation buttons with pending state and inline errors. */
export function ActionButtons({ buttons }: { buttons: ActionButton[] }) {
  const t = useTranslations("Listing.errors");
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap justify-end gap-1.5">
        {buttons.map((b) => (
          <Button
            key={b.key}
            size="sm"
            variant={b.tone === "primary" ? "primary" : b.tone === "danger" ? "ghost" : "outline"}
            disabled={pending || b.disabled}
            className={cn(b.tone === "danger" && "text-red-700 hover:bg-red-500/10 dark:text-red-300")}
            onClick={() => {
              if (b.confirm && !window.confirm(b.confirm)) return;
              setError(null);
              setBusy(b.key);
              startTransition(async () => {
                const result = await b.action();
                if (!result.ok) setError(result.error);
                setBusy(null);
              });
            }}
          >
            {pending && busy === b.key && <LoaderCircle aria-hidden className="animate-spin" />}
            {b.label}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {t(error as "server")}
        </p>
      )}
    </div>
  );
}
