import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { buttonVariants } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/field";
import { Link } from "@/i18n/navigation";
import { noIndex } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth");
  return { title: t("verifyTitle"), robots: noIndex };
}

/** Where the verification link lands: Better Auth adds ?error= when the token is bad or expired. */
export default async function VerifyEmailPage({ searchParams }: PageProps<"/[locale]/verify-email">) {
  const t = await getTranslations("Auth");
  return (
    <AuthShell title={t("verifyTitle")}>
      <Suspense fallback={null}>
        <VerifyBody searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function VerifyBody({ searchParams }: { searchParams: PageProps<"/[locale]/verify-email">["searchParams"] }) {
  const [t, params] = await Promise.all([getTranslations("Auth"), searchParams]);
  const failed = typeof params.error === "string";
  return (
    <>
      {failed ? (
        <div className="space-y-6" data-testid="verify-failed">
          <FormAlert>{t("verifyFailed")}</FormAlert>
          <Link href="/login" className={buttonVariants({ size: "lg", className: "w-full" })}>
            {t("verifyResendFromDashboard")}
          </Link>
        </div>
      ) : (
        <div className="space-y-6" data-testid="verify-done">
          <p role="status" className="flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm">
            <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
            {t("verifyDone")}
          </p>
          <Link href="/login" className={buttonVariants({ size: "lg", className: "w-full" })}>
            {t("continue")}
          </Link>
        </div>
      )}
    </>
  );
}
