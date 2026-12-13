"use client";

import { CheckCircle2, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FormAlert } from "@/components/ui/field";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { useHydrated } from "@/lib/use-hydrated";
import { PasswordInput } from "./password-input";

type ResetError = "mismatch" | "expired" | "passwordTooShort" | "passwordTooLong" | "tooManyAttempts" | "generic";

/** Sets a new password from the emailed token. Every other session is signed out. */
export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations("Auth");
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<ResetError | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const newPassword = String(form.get("password"));
    if (newPassword !== String(form.get("confirm"))) {
      setError("mismatch");
      return;
    }
    setPending(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword, token });
    setPending(false);
    if (error) {
      setError(
        error.status === 429
          ? "tooManyAttempts"
          : error.code === "INVALID_TOKEN"
            ? "expired"
            : error.code === "PASSWORD_TOO_SHORT"
              ? "passwordTooShort"
              : error.code === "PASSWORD_TOO_LONG"
                ? "passwordTooLong"
                : "generic",
      );
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className="space-y-6" data-testid="reset-done">
        <p role="status" className="flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm">
          <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
          {t("resetDone")}
        </p>
        <Link href="/login" className={buttonVariants({ size: "lg", className: "w-full" })}>
          {t("signIn")}
        </Link>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5">
      {error &&
        (error === "expired" ? (
          <FormAlert>
            {t("resetErrors.expired")}{" "}
            <Link href="/forgot-password" className="font-semibold underline">
              {t("requestNewLink")}
            </Link>
          </FormAlert>
        ) : (
          <FormAlert>{error === "mismatch" ? t("resetErrors.mismatch") : t(`errors.${error}`)}</FormAlert>
        ))}
      <Field label={t("newPassword")} htmlFor="password" hint={t("passwordHint")}>
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={8} maxLength={128} />
      </Field>
      <Field label={t("confirmPassword")} htmlFor="confirm">
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required minLength={8} maxLength={128} />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending || !hydrated} aria-busy={pending}>
        <KeyRound aria-hidden />
        {pending ? t("saving") : t("setNewPassword")}
      </Button>
    </form>
  );
}
