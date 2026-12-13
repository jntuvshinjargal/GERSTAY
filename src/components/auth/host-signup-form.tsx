"use client";

import { Building2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormAlert, Input } from "@/components/ui/field";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { useHydrated } from "@/lib/use-hydrated";
import { becomeHost } from "@/server/actions/host";
import { authErrorKey, type AuthErrorKey } from "./auth-errors";
import { PasswordInput } from "./password-input";

type ErrorKey = AuthErrorKey | "hostInvalid";

/**
 * New visitors create an account and a host profile in one go; signed-in
 * travellers only add their business details (the account is upgraded).
 */
export function HostSignupForm({ signedInAs }: { signedInAs: { name: string; email: string } | null }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [error, setError] = useState<ErrorKey | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  // Until hydration the form would submit natively (credentials in a URL).
  const hydrated = useHydrated();
  // Becomes true once the account exists, so a retry only resubmits the business step.
  const [accountReady, setAccountReady] = useState(Boolean(signedInAs));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    setInvalid([]);

    if (!accountReady) {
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
      setAccountReady(true);
    }

    const result = await becomeHost({
      businessName: String(form.get("businessName") ?? ""),
      businessRegNo: String(form.get("businessRegNo") ?? ""),
      phone: String(form.get("phone") ?? ""),
    });
    if (!result.ok) {
      setError(result.error === "invalid" ? "hostInvalid" : "generic");
      setInvalid(result.fields ?? []);
      setPending(false);
      return;
    }
    // Full page load so no signed-out prefetch is reused (see LoginForm).
    window.location.assign(getPathname({ href: "/owner", locale }));
  }

  return (
    <form method="post" onSubmit={onSubmit} className="space-y-5">
      {error && <FormAlert>{t(`errors.${error}`)}</FormAlert>}

      {accountReady ? (
        signedInAs && (
          <FormAlert tone="info">{t("upgradingAs", { name: signedInAs.name, email: signedInAs.email })}</FormAlert>
        )
      ) : (
        <fieldset className="space-y-5">
          <legend className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">{t("stepAccount")}</legend>
          <Field label={t("name")} htmlFor="name">
            <Input id="name" name="name" autoComplete="name" required minLength={2} maxLength={80} />
          </Field>
          <Field label={t("email")} htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label={t("password")} htmlFor="password" hint={t("passwordHint")}>
            <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={8} maxLength={128} />
          </Field>
        </fieldset>
      )}

      <fieldset className="space-y-5">
        <legend className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted">{t("stepBusiness")}</legend>
        <Field label={t("businessName")} htmlFor="businessName" hint={t("businessNameHint")}>
          <Input
            id="businessName"
            name="businessName"
            required
            minLength={2}
            maxLength={120}
            aria-invalid={invalid.includes("businessName")}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("businessRegNo")} htmlFor="businessRegNo" aside={<span className="text-xs text-muted">{t("optional")}</span>}>
            <Input id="businessRegNo" name="businessRegNo" maxLength={40} aria-invalid={invalid.includes("businessRegNo")} />
          </Field>
          <Field label={t("phone")} htmlFor="phone" aside={<span className="text-xs text-muted">{t("optional")}</span>}>
            <Input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              maxLength={30}
              placeholder="+976 9911 2233"
              aria-invalid={invalid.includes("phone")}
            />
          </Field>
        </div>
      </fieldset>

      <Button type="submit" variant="accent" size="lg" className="w-full" disabled={pending || !hydrated} aria-busy={pending}>
        <Building2 aria-hidden />
        {pending ? t("creatingAccount") : accountReady ? t("becomeHost") : t("createHostAccount")}
      </Button>
      <p className="text-center text-xs text-muted">{t("hostReviewNote")}</p>
    </form>
  );
}
