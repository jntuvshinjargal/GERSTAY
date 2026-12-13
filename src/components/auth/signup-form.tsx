"use client";

import { UserPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormAlert, Input } from "@/components/ui/field";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { useHydrated } from "@/lib/use-hydrated";
import { locales } from "@/i18n/routing";
import { authErrorKey, safeNextPath, type AuthErrorKey } from "./auth-errors";
import { GoogleButton } from "./google-button";
import { PasswordInput } from "./password-input";

export function SignupForm({ googleEnabled }: { googleEnabled: boolean }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [pending, setPending] = useState(false);
  // Until hydration the form would submit natively (credentials in a URL).
  const hydrated = useHydrated();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")).trim(),
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
      preferredLocale: locale,
      callbackURL: getPathname({ href: "/verify-email", locale }),
    });
    if (error) {
      setError(authErrorKey(error));
      setPending(false);
      return;
    }
    // Signing up from a booking step returns there (same rule as login).
    const next = safeNextPath(new URLSearchParams(window.location.search).get("next"), locales);
    // Full page load so no signed-out prefetch is reused (see LoginForm).
    window.location.assign(getPathname({ href: next ?? "/tourist", locale }));
  }

  return (
    <>
      {googleEnabled && <GoogleButton />}
      <form method="post" onSubmit={onSubmit} className="space-y-5">
        {error && <FormAlert>{t(`errors.${error}`)}</FormAlert>}
        <Field label={t("name")} htmlFor="name">
          <Input id="name" name="name" autoComplete="name" required minLength={2} maxLength={80} />
        </Field>
        <Field label={t("email")} htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
        </Field>
        <Field label={t("password")} htmlFor="password" hint={t("passwordHint")}>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            aria-describedby="password-hint"
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={pending || !hydrated} aria-busy={pending}>
          <UserPlus aria-hidden />
          {pending ? t("creatingAccount") : t("createAccount")}
        </Button>
        <p className="text-center text-xs text-muted">{t("terms")}</p>
      </form>
    </>
  );
}
