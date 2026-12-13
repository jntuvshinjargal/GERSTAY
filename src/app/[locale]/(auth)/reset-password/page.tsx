import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { FormAlert } from "@/components/ui/field";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { noIndex } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth");
  return { title: t("resetTitle"), robots: noIndex };
}

/** Reached from the emailed link: Better Auth checks the token, then redirects here with ?token= (or ?error=). */
export default async function ResetPasswordPage({ searchParams }: PageProps<"/[locale]/reset-password">) {
  const t = await getTranslations("Auth");
  return (
    <AuthShell title={t("resetTitle")}>
      <Suspense fallback={null}>
        <ResetBody searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function ResetBody({ searchParams }: { searchParams: PageProps<"/[locale]/reset-password">["searchParams"] }) {
  const [t, params] = await Promise.all([getTranslations("Auth"), searchParams]);
  const token = typeof params.token === "string" && /^[\w-]{8,200}$/.test(params.token) ? params.token : null;
  if (!token) {
    return (
      <div className="space-y-6" data-testid="reset-invalid">
        <FormAlert>{t("resetErrors.expired")}</FormAlert>
        <Link href="/forgot-password" className={buttonVariants({ size: "lg", className: "w-full" })}>
          {t("requestNewLink")}
        </Link>
      </div>
    );
  }
  return (
    <>
      <p className="-mt-6 mb-8 text-muted">{t("resetSubtitle")}</p>
      <ResetPasswordForm token={token} />
    </>
  );
}
