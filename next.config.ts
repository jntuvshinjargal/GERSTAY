import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { mediaRemotePatterns, securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // The Docker image builds with NEXT_OUTPUT=standalone (a self-contained
  // server.js with only the files it needs); `next start` uses the normal output.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Uploaded photos and the email outbox are runtime data (a volume in
  // production), and the sources are compiled: keep both out of the trace.
  outputFileTracingExcludes: { "*": ["./storage/**/*", "./src/**/*"] },
  cacheComponents: true,
  poweredByHeader: false,
  // Photos on an S3/R2 public domain (MEDIA_DRIVER=s3) go through next/image too.
  images: { remotePatterns: mediaRemotePatterns(process.env.MEDIA_PUBLIC_URL) },
  // Evaluated at build time: APP_URL, MEDIA_PUBLIC_URL, CSP_MAP_HOSTS and the
  // NEXT_PUBLIC_ map settings must be set when building (see docs/DEPLOY.md).
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(process.env, process.env.NODE_ENV !== "production") }];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
