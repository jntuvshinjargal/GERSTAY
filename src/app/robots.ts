import type { MetadataRoute } from "next";
import { locales } from "@/i18n/routing";
import { appUrl } from "@/server/app-url";

/** /robots.txt: public pages are open; dashboards, booking steps, auth and APIs are not. */
export default function robots(): MetadataRoute.Robots {
  const privatePaths = ["tourist", "owner", "admin", "book", "checkout", "login", "forgot-password", "reset-password", "verify-email"];
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Spelled out per language: "/*/owner" would also match /en/signup/owner.
        disallow: ["/api/", ...locales.flatMap((l) => privatePaths.map((p) => `/${l}/${p}`))],
      },
    ],
    sitemap: `${appUrl()}/sitemap.xml`,
    host: appUrl(),
  };
}
