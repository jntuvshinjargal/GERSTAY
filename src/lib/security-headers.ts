/**
 * HTTP security headers for every response, built from the environment at
 * build time (next.config.ts). Pure, so it can be tested.
 *
 * The Content Security Policy allows scripts and styles from this site only.
 * 'unsafe-inline' stays on scripts because Next.js streams inline scripts and
 * nonces would make every page dynamic (no static shells with Cache
 * Components). Network access is limited to this site plus the configured
 * map provider and media host. Payment pages are reached by redirect, so no
 * provider scripts are allowed in.
 */
type Env = Record<string, string | undefined>;

const origin = (url: string | undefined): string | null => {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

export function contentSecurityPolicy(env: Env, dev = false): string {
  const mapHosts = [
    env.NEXT_PUBLIC_MAPTILER_KEY ? "https://api.maptiler.com" : null,
    origin(env.NEXT_PUBLIC_MAP_STYLE),
    ...(env.CSP_MAP_HOSTS ?? "").split(/\s+/).map(origin),
  ].filter((h): h is string => Boolean(h));
  const media = origin(env.MEDIA_PUBLIC_URL);
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter(Boolean))].join(" ");

  const directives: Record<string, string> = {
    "default-src": "'self'",
    "script-src": uniq(["'self'", "'unsafe-inline'", dev ? "'unsafe-eval'" : null]),
    "style-src": "'self' 'unsafe-inline'",
    "img-src": uniq(["'self'", "data:", "blob:", media, ...mapHosts]),
    "font-src": "'self' data:",
    "connect-src": uniq(["'self'", ...mapHosts, dev ? "ws:" : null]),
    // MapLibre runs its tile parser in a blob: worker.
    "worker-src": "'self' blob:",
    "child-src": "'self' blob:",
    "frame-src": "'none'",
    "frame-ancestors": "'none'",
    "object-src": "'none'",
    "base-uri": "'self'",
    "form-action": "'self'",
    "manifest-src": "'self'",
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v}`);
  if (!dev && env.APP_URL?.startsWith("https://")) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

export function securityHeaders(env: Env, dev = false): { key: string; value: string }[] {
  const headers = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(env, dev) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    // Location is used by "Near me" on this site only; nothing else is needed.
    { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=(), usb=(), interest-cohort=()" },
  ];
  if (!dev && env.APP_URL?.startsWith("https://")) {
    headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  }
  return headers;
}

/** next/image remote pattern for the public media host, if one is configured. */
export function mediaRemotePatterns(publicUrl: string | undefined): URL[] {
  if (!publicUrl) return [];
  try {
    const u = new URL(publicUrl.replace(/\/$/, "") + "/**");
    return [u];
  } catch {
    return [];
  }
}
