"use client";

import { Eye, LoaderCircle, Send, Trash2, Undo2, CloudOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/field";
import { Link } from "@/i18n/navigation";
import type { ActionResult, ListingStatus } from "@/lib/listing/schemas";
import { deleteListing, submitListing, unpublishListing, withdrawListing } from "@/server/actions/listings";

export function StatusActions({
  propertyId,
  slug,
  status,
  canSubmit,
}: {
  propertyId: string;
  slug: string;
  status: ListingStatus;
  canSubmit: boolean;
}) {
  const t = useTranslations("Listing");
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (key: string, fn: () => Promise<ActionResult>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setError(null);
    setBusy(key);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) setError(result.error);
      setBusy(null);
    });
  };

  const spinner = (key: string) => (pending && busy === key ? <LoaderCircle aria-hidden className="animate-spin" /> : null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {status === "draft" && (
          <>
            <Button
              variant="accent"
              size="sm"
              disabled={pending || !canSubmit}
              onClick={() => run("submit", () => submitListing(propertyId))}
            >
              {spinner("submit") ?? <Send aria-hidden />}
              {t("status.submit")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => run("delete", () => deleteListing(propertyId, locale as "en"), t("status.deleteConfirm"))}
              className="text-red-700 hover:bg-red-500/10 dark:text-red-300"
            >
              {spinner("delete") ?? <Trash2 aria-hidden />}
              {t("status.delete")}
            </Button>
          </>
        )}
        {status === "pending_review" && (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => run("withdraw", () => withdrawListing(propertyId))}>
            {spinner("withdraw") ?? <Undo2 aria-hidden />}
            {t("status.withdraw")}
          </Button>
        )}
        {status !== "published" && (
          <Link href={`/stays/${slug}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <Eye aria-hidden />
            {t("preview")}
          </Link>
        )}
        {status === "published" && (
          <>
            <Link href={`/stays/${slug}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Eye aria-hidden />
              {t("viewLive")}
            </Link>
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => run("unpublish", () => unpublishListing(propertyId), t("status.unpublishConfirm"))}
            >
              {spinner("unpublish") ?? <CloudOff aria-hidden />}
              {t("status.unpublish")}
            </Button>
          </>
        )}
      </div>
      {error && <FormAlert>{t(`errors.${error}` as "errors.server")}</FormAlert>}
    </div>
  );
}
