import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/server/db";
import { accounts, sessions, users, verifications } from "@/server/db/schema";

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
      // Turned on once transactional email (Resend) is configured.
      requireEmailVerification: false,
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
      },
      // In-memory: fine for one instance. Move to Redis before scaling out.
      storage: "memory",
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
