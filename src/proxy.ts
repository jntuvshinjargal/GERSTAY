import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { locales, routing } from "./i18n/routing";

const intl = createMiddleware(routing);

// /{locale}/tourist, /{locale}/owner and /{locale}/admin require a session.
const protectedPath = new RegExp(`^/(${locales.join("|")})/(tourist|owner|admin)(/|$)`);

export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const match = pathname.match(protectedPath);

  // Optimistic check only (cookie present?). Layouts and Server Actions verify
  // the session and role against the database.
  if (match && !getSessionCookie(request, { cookiePrefix: "gerstay" })) {
    const login = new URL(`/${match[1]}/login`, request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }

  return intl(request);
}

export const config = {
  // Everything except API routes, Next internals and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
