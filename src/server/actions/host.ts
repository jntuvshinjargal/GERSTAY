"use server";

import { eq, and, ne } from "drizzle-orm";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { ownerProfiles, users } from "@/server/db/schema";
import { log } from "@/server/log";

const hostSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  businessRegNo: z.string().trim().max(40).optional().default(""),
  phone: z
    .string()
    .trim()
    .max(30)
    .regex(/^[+\d\s()-]*$/)
    .optional()
    .default(""),
});

export type BecomeHostResult =
  | { ok: true }
  | { ok: false; error: "unauthorized" | "invalid" | "server"; fields?: string[] };

/**
 * Turns the signed-in account into a host: creates (or updates) the owner
 * profile and sets role = owner. Admins keep their role. New hosts start as
 * "pending" until an admin verifies the business.
 */
export async function becomeHost(input: {
  businessName: string;
  businessRegNo?: string;
  phone?: string;
}): Promise<BecomeHostResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "unauthorized" };

  const parsed = hostSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "invalid",
      fields: [...new Set(parsed.error.issues.map((i) => String(i.path[0])))],
    };
  }
  const { businessName, businessRegNo, phone } = parsed.data;

  try {
    await getDb().transaction(async (tx) => {
      await tx
        .insert(ownerProfiles)
        .values({ userId: user.id, businessName, businessRegNo: businessRegNo || null })
        .onConflictDoUpdate({
          target: ownerProfiles.userId,
          set: { businessName, businessRegNo: businessRegNo || null },
        });
      if (phone) await tx.update(users).set({ phone }).where(eq(users.id, user.id));
      await tx
        .update(users)
        .set({ role: "owner" })
        .where(and(eq(users.id, user.id), ne(users.role, "admin")));
    });
  } catch (err) {
    log.error("host.become_failed", { err });
    return { ok: false, error: "server" };
  }
  return { ok: true };
}
