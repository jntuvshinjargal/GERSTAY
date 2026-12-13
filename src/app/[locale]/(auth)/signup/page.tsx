import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { KeepNextLink } from "@/components/auth/keep-next-link";
import { AuthShell } from "@/components/auth/auth-shell";
import { RedirectIfSignedIn } from "@/components/auth/redirect-if-signed-in";
import { SignupForm } from "@/components/auth/signup-form";
import { Link } from "@/i18n/navigation";
import { isGoogleAuthEnabled } from "@/server/auth";
import { locale as rootLocale } from "next/root-params";
import { alternates } from "@/lib/seo";
import type { Locale } from "@/i18n/routing";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Pages");
  return { title: t("signup"), alternates: alternates("/signup", (await rootLocale()) as Locale) };
}

export default async function SignupPage({ searchParams }: PageProps<"/[locale]/signup">) {
  const t = await getTranslations("Auth");
  return (
    <AuthShell
      title={t("signupTitle")}
      subtitle={t("signupSubtitle")}
      footer={
        <div className="space-y-2">
          <p>
            {t("haveAccount")}{" "}
            <KeepNextLink href="/login" className="font-semibold text-primary hover:underline">
              {t("loginLink")}
            </KeepNextLink>
          </p>
          <p>
            {t("areYouHost")}{" "}
            <Link href="/signup/owner" className="font-semibold text-primary hover:underline">
              {t("hostSignupLink")}
            </Link>
          </p>
        </div>
      }
    >
      <SignupForm googleEnabled={isGoogleAuthEnabled()} />
      <Suspense fallback={null}>
        <RedirectIfSignedIn searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}
