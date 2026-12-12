import "server-only";

/** The app's public origin (APP_URL), without a trailing slash. Used in emails and payment return URLs. */
export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
