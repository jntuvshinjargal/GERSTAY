import "server-only";
import { getTranslations } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";
import { log } from "@/server/log";
import { layout, sendEmail } from "./index";

type AccountUser = { email: string; name?: string | null; preferredLocale?: unknown };

const localeOf = (u: AccountUser): Locale =>
  (routing.locales as readonly unknown[]).includes(u.preferredLocale) ? (u.preferredLocale as Locale) : routing.defaultLocale;

/**
 * Account emails, in the user's preferred language. Called by Better Auth;
 * not awaited there, so the response time doesn't reveal whether an address
 * has an account.
 */
export async function sendPasswordResetEmail(user: AccountUser, url: string): Promise<void> {
  const locale = localeOf(user);
  const t = await getTranslations({ locale, namespace: "Email" });
  await sendEmail({
    to: user.email,
    tag: "password-reset",
    subject: t("resetPassword.subject"),
    ...layout({
      lang: locale,
      heading: t("resetPassword.heading"),
      intro: t("resetPassword.intro", { name: user.name || user.email }),
      rows: [],
      note: t("resetPassword.note"),
      cta: { label: t("resetPassword.cta"), href: url },
      footer: t("footer"),
    }),
  });
}

export async function sendVerificationEmail(user: AccountUser, url: string): Promise<void> {
  const locale = localeOf(user);
  const t = await getTranslations({ locale, namespace: "Email" });
  await sendEmail({
    to: user.email,
    tag: "verify-email",
    subject: t("verifyEmail.subject"),
    ...layout({
      lang: locale,
      heading: t("verifyEmail.heading"),
      intro: t("verifyEmail.intro", { name: user.name || user.email }),
      rows: [],
      note: t("verifyEmail.note"),
      cta: { label: t("verifyEmail.cta"), href: url },
      footer: t("footer"),
    }),
  });
}

/** Fire and forget, with failures logged. */
export function inBackground(task: Promise<void>, what: string) {
  task.catch((err) => log.error("email.background_failed", { what, err }));
}
