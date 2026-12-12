import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getCurrentUser, roleHome } from "@/server/auth/session";

/** Render inside <Suspense>: sends signed-in visitors away from guest-only pages. */
export async function RedirectIfSignedIn() {
  const user = await getCurrentUser();
  if (user) redirect({ href: roleHome[user.role], locale: await getLocale() });
  return null;
}
