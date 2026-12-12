import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { MobileNav } from "./mobile-nav";
import { UserMenu } from "./user-menu";

/** Streams in per request (reads the session); the rest of the header is static. */
export async function HeaderAuth() {
  const user = await getCurrentUser();
  const headerUser = user ? { name: user.name, email: user.email, role: user.role } : null;
  return (
    <>
      <div className="ml-2 hidden items-center gap-2 sm:flex">
        {headerUser ? <UserMenu user={headerUser} /> : <GuestButtons />}
      </div>
      <MobileNav user={headerUser} />
    </>
  );
}

function GuestButtons() {
  const t = useTranslations("Nav");
  return (
    <>
      <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
        {t("login")}
      </Link>
      <Link href="/signup" className={buttonVariants({ variant: "primary", size: "sm" })}>
        {t("signup")}
      </Link>
    </>
  );
}

export function HeaderAuthFallback() {
  return (
    <>
      <div className="ml-2 hidden h-10 w-36 animate-pulse rounded-full bg-surface-muted sm:block" aria-hidden />
      <div className="size-10 md:hidden" aria-hidden />
    </>
  );
}
