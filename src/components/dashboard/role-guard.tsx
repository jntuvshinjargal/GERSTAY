import type { ReactNode } from "react";
import { VerifyEmailBanner } from "@/components/auth/verify-email-banner";
import { requireRole, type Role } from "@/server/auth/session";

/** Verifies the session and role against the database before rendering children. */
export async function RoleGuard({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const user = await requireRole(...roles);
  return (
    <>
      {!user.emailVerified && <VerifyEmailBanner email={user.email} />}
      {children}
    </>
  );
}
