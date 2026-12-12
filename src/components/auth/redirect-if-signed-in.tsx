import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { locales } from "@/i18n/routing";
import { getCurrentUser, roleHome } from "@/server/auth/session";
import { safeNextPath } from "./auth-errors";

/**
 * Render inside <Suspense>: sends signed-in visitors away from guest-only
 * pages, to ?next= when it's a safe local path (e.g. back to a booking), else
 * to their dashboard.
 */
export async function RedirectIfSignedIn({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!user) return null;
  const raw = (await searchParams)?.next;
  const next = safeNextPath(typeof raw === "string" ? raw : null, locales);
  redirect({ href: next ?? roleHome[user.role], locale: await getLocale() });
  return null;
}
