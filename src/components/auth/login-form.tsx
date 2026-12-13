"use client";

import { LogIn } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormAlert, Input } from "@/components/ui/field";
import { getPathname, Link } from "@/i18n/navigation";
import { locales } from "@/i18n/routing";
import { authClient } from "@/lib/auth-client";
import { useHydrated } from "@/lib/use-hydrated";
import { authErrorKey, safeNextPath, type AuthErrorKey } from "./auth-errors";
import { GoogleButton } from "./google-button";
import { PasswordInput } from "./password-input";

const roleHome = { tourist: "/tourist", owner: "/owner", admin: "/admin" } as const;

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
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
    const { data, error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
      rememberMe: form.get("remember") === "on",
    });
    if (error || !data) {
      setError(authErrorKey(error));
      setPending(false);
      return;
    }
    const next = safeNextPath(new URLSearchParams(window.location.search).get("next"), locales);
    const role = (data.user.role ?? "tourist") as keyof typeof roleHome;
    // A full page load: the client router may hold prefetches made while signed
    // out (e.g. a redirect to this login page) that would otherwise be reused.
    window.location.assign(getPathname({ href: next ?? roleHome[role] ?? "/tourist", locale }));
  }

  return (
    <>
      {googleEnabled && <GoogleButton />}
      <form method="post" onSubmit={onSubmit} className="space-y-5" noValidate={false}>
        {error && <FormAlert>{t(`errors.${error}`)}</FormAlert>}
        <Field label={t("email")} htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
        </Field>
        <Field
          label={t("password")}
          htmlFor="password"
          aside={
            <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
              {t("forgotLink")}
            </Link>
          }
        >
          <PasswordInput id="password" name="password" autoComplete="current-password" required minLength={8} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" name="remember" defaultChecked className="size-4 rounded accent-[var(--primary)]" />
          {t("rememberMe")}
        </label>
        <Button type="submit" size="lg" className="w-full" disabled={pending || !hydrated} aria-busy={pending}>
          <LogIn aria-hidden />
          {pending ? t("signingIn") : t("signIn")}
        </Button>
      </form>
    </>
  );
}
