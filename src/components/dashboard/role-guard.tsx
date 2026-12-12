import type { ReactNode } from "react";
import { requireRole, type Role } from "@/server/auth/session";

/** Verifies the session and role against the database before rendering children. */
export async function RoleGuard({ roles, children }: { roles: Role[]; children: ReactNode }) {
  await requireRole(...roles);
  return <>{children}</>;
}
