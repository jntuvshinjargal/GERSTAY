import "server-only";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import { getAuth } from "./index";

export type Role = "tourist" | "owner" | "admin";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: Role;
  preferredLocale: "en" | "mn" | "zh";
};

/** Where each role lands after signing in. */
export const roleHome: Record<Role, "/tourist" | "/owner" | "/admin"> = {
  tourist: "/tourist",
  owner: "/owner",
  admin: "/admin",
};

/**
 * The signed-in user, or null. Reads request headers, so call it only from
 * components inside <Suspense>, Server Actions or Route Handlers.
 * Deduplicated per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Read the request first: while prerendering, this is where rendering stops,
  // before the auth and database clients are created (a Docker build has no
  // DATABASE_URL).
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const u = session.user;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    emailVerified: Boolean(u.emailVerified),
    image: u.image ?? null,
    role: (u.role as Role) ?? "tourist",
    preferredLocale: (u.preferredLocale as CurrentUser["preferredLocale"]) ?? "en",
  };
});

/** Redirects to login when signed out. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect({ href: "/login", locale: await getLocale() });
  }
  return user!;
}

/**
 * Authorizes a role. Signed-out users go to login; signed-in users with
 * another role are sent to their own dashboard. Admins may enter any area.
 */
export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin" && !roles.includes(user.role)) {
    redirect({ href: roleHome[user.role], locale: await getLocale() });
  }
  return user;
}
