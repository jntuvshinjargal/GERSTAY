"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/listing/schemas";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { ownerProfiles, properties } from "@/server/db/schema";

// Moderation. Every action re-checks that the caller is an admin.

const uuid = z.uuid();
type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });

async function isAdmin() {
  const user = await getCurrentUser();
  return user?.role === "admin";
}

const touch = () => revalidatePath("/[locale]", "layout");

type Status = "draft" | "pending_review" | "published" | "suspended";

async function moveListing(propertyId: string, from: Status, to: Status): Promise<ActionResult> {
  if (!(await isAdmin())) return fail("unauthorized");
  if (!uuid.safeParse(propertyId).success) return fail("notFound");
  const rows = await getDb()
    .update(properties)
    .set({ status: to })
    .where(and(eq(properties.id, propertyId), eq(properties.status, from)))
    .returning({ id: properties.id });
  if (!rows.length) return fail("invalidState");
  touch();
  return { ok: true };
}

/** pending_review → published. Only listings of verified hosts can go live. */
export async function approveListing(propertyId: string): Promise<ActionResult> {
  if (!(await isAdmin())) return fail("unauthorized");
  if (!uuid.safeParse(propertyId).success) return fail("notFound");
  const [host] = await getDb()
    .select({ status: ownerProfiles.verificationStatus })
    .from(properties)
    .innerJoin(ownerProfiles, eq(ownerProfiles.userId, properties.ownerId))
    .where(eq(properties.id, propertyId));
  if (!host) return fail("notFound");
  if (host.status !== "verified") return fail("hostNotVerified");
  return moveListing(propertyId, "pending_review", "published");
}

/** pending_review → draft: the host fixes it and submits again. */
export async function rejectListing(propertyId: string): Promise<ActionResult> {
  return moveListing(propertyId, "pending_review", "draft");
}

export async function suspendListing(propertyId: string): Promise<ActionResult> {
  return moveListing(propertyId, "published", "suspended");
}

export async function reinstateListing(propertyId: string): Promise<ActionResult> {
  return moveListing(propertyId, "suspended", "published");
}

export async function verifyHost(userId: string): Promise<ActionResult> {
  if (!(await isAdmin())) return fail("unauthorized");
  if (!uuid.safeParse(userId).success) return fail("notFound");
  const rows = await getDb()
    .update(ownerProfiles)
    .set({ verificationStatus: "verified" })
    .where(eq(ownerProfiles.userId, userId))
    .returning({ id: ownerProfiles.userId });
  if (!rows.length) return fail("notFound");
  touch();
  return { ok: true };
}

/** Rejects a host. Their live listings are suspended and queued ones go back to draft. */
export async function rejectHost(userId: string): Promise<ActionResult> {
  if (!(await isAdmin())) return fail("unauthorized");
  if (!uuid.safeParse(userId).success) return fail("notFound");
  const found = await getDb().transaction(async (tx) => {
    const rows = await tx
      .update(ownerProfiles)
      .set({ verificationStatus: "rejected" })
      .where(eq(ownerProfiles.userId, userId))
      .returning({ id: ownerProfiles.userId });
    if (!rows.length) return false;
    await tx
      .update(properties)
      .set({ status: "suspended" })
      .where(and(eq(properties.ownerId, userId), eq(properties.status, "published")));
    await tx
      .update(properties)
      .set({ status: "draft" })
      .where(and(eq(properties.ownerId, userId), inArray(properties.status, ["pending_review"])));
    return true;
  });
  if (!found) return fail("notFound");
  touch();
  return { ok: true };
}
