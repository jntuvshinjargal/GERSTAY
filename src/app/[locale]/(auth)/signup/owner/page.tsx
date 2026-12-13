import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { HostSignupForm } from "@/components/auth/host-signup-form";
import { Link, redirect } from "@/i18n/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { locale as rootLocale } from "next/root-params";
import { alternates } from "@/lib/seo";
import type { Locale } from "@/i18n/routing";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Pages");
  return { title: t("signupOwner"), alternates: alternates("/signup/owner", (await rootLocale()) as Locale) };
}

/** Hosts go straight to their dashboard; travellers get the upgrade form. */
async function HostSignup() {
  const user = await getCurrentUser();
  if (user && user.role !== "tourist") {
    redirect({ href: user.role === "admin" ? "/admin" : "/owner", locale: await getLocale() });
  }
  return <HostSignupForm signedInAs={user ? { name: user.name, email: user.email } : null} />;
}

function FormSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="space-y-2">
          <div className="h-4 w-24 animate-pulse rounded bg-surface-muted" />
          <div className="h-11 animate-pulse rounded-xl bg-surface-muted" />
        </div>
      ))}
    </div>
  );
}

export default async function HostSignupPage() {
  const t = await getTranslations("Auth");
  return (
    <AuthShell
      title={t("hostTitle")}
      subtitle={t("hostSubtitle")}
      footer={
        <>
          {t("haveAccount")}{" "}
          <Link href={{ pathname: "/login", query: { next: "/signup/owner" } }} className="font-semibold text-primary hover:underline">
            {t("loginLink")}
          </Link>
        </>
      }
    >
      <Suspense fallback={<FormSkeleton />}>
        <HostSignup />
      </Suspense>
    </AuthShell>
  );
}
