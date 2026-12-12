"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";

export type FavoriteResult = { ok: true; favorite: boolean } | { ok: false; error: "signIn" | "notFound" };

/** Saves or un-saves a published stay for the signed-in user. */
export async function toggleFavorite(propertyId: string, favorite: boolean): Promise<FavoriteResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "signIn" };
  if (!z.uuid().safeParse(propertyId).success) return { ok: false, error: "notFound" };

  const db = getDb();
  if (favorite) {
    const rows = await db.execute(sql`
      INSERT INTO favorites (user_id, property_id)
      SELECT ${user.id}, p.id FROM properties p WHERE p.id = ${propertyId} AND p.status = 'published'
      ON CONFLICT DO NOTHING
      RETURNING 1`);
    if (!rows.length) {
      const [exists] = await db.execute(sql`SELECT 1 FROM properties WHERE id = ${propertyId} AND status = 'published'`);
      if (!exists) return { ok: false, error: "notFound" };
    }
  } else {
    await db.execute(sql`DELETE FROM favorites WHERE user_id = ${user.id} AND property_id = ${propertyId}`);
  }
  revalidatePath("/[locale]/tourist", "layout");
  return { ok: true, favorite };
}
