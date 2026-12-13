"use client";

import { Loader2, MailWarning } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

/** Shown in dashboards until the account's email address is confirmed. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function resend() {
    setState("sending");
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: getPathname({ href: "/verify-email", locale }) });
    setState(error ? "error" : "sent");
  }

  return (
    <div role="status" className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-warm/40 bg-warm/10 p-4 text-sm" data-testid="verify-banner">
      <MailWarning aria-hidden className="size-5 shrink-0 text-amber-700 dark:text-warm" />
      <p className="min-w-0 flex-1">{t("verifyBanner", { email })}</p>
      {state === "sent" ? (
        <p className="font-medium">{t("verifySent")}</p>
      ) : (
        <button
          type="button"
          onClick={resend}
          disabled={state === "sending"}
          className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline disabled:opacity-60"
        >
          {state === "sending" && <Loader2 aria-hidden className="size-4 animate-spin" />}
          {state === "error" ? t("verifyRetry") : t("verifyResend")}
        </button>
      )}
    </div>
  );
}
