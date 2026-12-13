"use client";

import { MailCheck, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormAlert, Input } from "@/components/ui/field";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { useHydrated } from "@/lib/use-hydrated";

/**
 * Asks for a reset link. The answer is the same whether or not the address
 * has an account, so the form can't be used to find out who is registered.
 */
export function ForgotPasswordForm() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<"tooManyAttempts" | "generic" | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setPending(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: getPathname({ href: "/reset-password", locale }),
    });
    setPending(false);
    if (error) {
      setError(error.status === 429 ? "tooManyAttempts" : "generic");
      return;
    }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <div role="status" className="flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm" data-testid="reset-sent">
        <MailCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
        <p>{t("resetSent", { email: sentTo })}</p>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5">
      {error && <FormAlert>{t(`errors.${error}`)}</FormAlert>}
      <Field label={t("email")} htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending || !hydrated} aria-busy={pending}>
        <Send aria-hidden />
        {pending ? t("sending") : t("sendResetLink")}
      </Button>
    </form>
  );
}
