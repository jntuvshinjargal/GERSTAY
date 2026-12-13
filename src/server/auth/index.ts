import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/server/db";
import { accounts, sessions, users, verifications } from "@/server/db/schema";
import { inBackground, sendPasswordResetEmail, sendVerificationEmail } from "@/server/email/account";
import { allow, consume } from "@/server/rate-limit";

export const AUTH_COOKIE_PREFIX = "gerstay";

export const isGoogleAuthEnabled = () =>
  Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

function createAuth() {
  return betterAuth({
    appName: "GERSTAY",
    baseURL: process.env.APP_URL,
    secret: process.env.AUTH_SECRET,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { users, sessions, accounts, verifications },
    }),
    advanced: {
      cookiePrefix: AUTH_COOKIE_PREFIX,
      // The header your reverse proxy sets to the client's address (see docs/DEPLOY.md).
      ipAddress: { ipAddressHeaders: [process.env.CLIENT_IP_HEADER || "x-forwarded-for"] },
      database: { generateId: "uuid" },
    },
    user: {
      modelName: "users",
      fields: { image: "avatarUrl" },
      additionalFields: {
        // Never settable from sign-up: hosts are created by the becomeHost
        // server action, admins only in the database.
        role: {
          type: ["tourist", "owner", "admin"],
          required: false,
          defaultValue: "tourist",
          input: false,
        },
        preferredLocale: {
          type: ["en", "mn", "zh"],
          required: false,
          defaultValue: "en",
          input: true,
        },
      },
    },
    session: {
      modelName: "sessions",
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh expiry at most daily
    },
    account: {
      modelName: "accounts",
      accountLinking: { enabled: true, trustedProviders: ["google"] },
    },
    verification: { modelName: "verifications" },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
      // Verification emails go out on sign-up; set REQUIRE_EMAIL_VERIFICATION=1
      // to also refuse sign-in until the address is confirmed.
      requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === "1",
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      // Per-IP limits are the rules above; this caps mail to one address (3 per
      // 15 minutes) however many IPs ask. Silent, so the response stays the same.
      sendResetPassword: async ({ user, url }) =>
        inBackground(
          allow("passwordReset", user.id).then((ok) => (ok ? sendPasswordResetEmail(user, url) : undefined)),
          "password-reset",
        ),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) => inBackground(sendVerificationEmail(user, url), "verify-email"),
    },
    socialProviders: isGoogleAuthEnabled()
      ? {
          google: {
            clientId: process.env.AUTH_GOOGLE_ID!,
            clientSecret: process.env.AUTH_GOOGLE_SECRET!,
          },
        }
      : {},
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 15 * 60, max: 5 },
        "/reset-password": { window: 60, max: 10 },
        "/send-verification-email": { window: 5 * 60, max: 3 },
      },
      // Redis when REDIS_URL is set (limits hold across instances), memory otherwise.
      customStorage: { consume },
    },
    plugins: [nextCookies()], // must stay last
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { gerstayAuth?: Auth };

/** Lazily built so importing auth never needs a database or secret (e.g. at build time). */
export function getAuth(): Auth {
  globalForAuth.gerstayAuth ??= createAuth();
  return globalForAuth.gerstayAuth;
}
