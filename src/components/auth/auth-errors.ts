/** Maps Better Auth error codes / HTTP status to keys in the "Auth.errors" messages. */
export type AuthErrorKey =
  | "invalidCredentials"
  | "emailTaken"
  | "passwordTooShort"
  | "passwordTooLong"
  | "invalidEmail"
  | "tooManyAttempts"
  | "generic";

export function authErrorKey(error: { code?: string; status?: number } | null | undefined): AuthErrorKey {
  if (!error) return "generic";
  if (error.status === 429) return "tooManyAttempts";
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "INVALID_PASSWORD":
      return "invalidCredentials";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "emailTaken";
    case "PASSWORD_TOO_SHORT":
      return "passwordTooShort";
    case "PASSWORD_TOO_LONG":
      return "passwordTooLong";
    case "INVALID_EMAIL":
      return "invalidEmail";
    default:
      return "generic";
  }
}

/** Only allow same-site relative paths as post-login destinations; strip the locale prefix. */
export function safeNextPath(next: string | null | undefined, locales: readonly string[]): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  const stripped = next.replace(new RegExp(`^/(${locales.join("|")})(?=/|$)`), "");
  return stripped || "/";
}
