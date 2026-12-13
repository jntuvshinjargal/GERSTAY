import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import sharp from "sharp";
import { LIMITS } from "@/lib/listing/schemas";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { propertyImages } from "@/server/db/schema";
import { getEditableProperty } from "@/server/queries/listings";
import { allow } from "@/server/rate-limit";
import { getStorage } from "@/server/storage";
import { log } from "@/server/log";

// Photo upload. A Route Handler rather than a Server Action because actions
// cap request bodies at 1 MB. Every image is decoded and re-encoded with
// sharp: that normalises orientation, caps the size, and drops all metadata
// (EXIF GPS, camera serials) so nothing private leaks to guests.

const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "avif", "heif", "tiff"]);
const MAX_EDGE = 2000;
const MAX_FILES_PER_REQUEST = 12;

type UploadError = { name: string; error: "tooLarge" | "notImage" | "limit" | "server" };

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  // Browsers always send Origin on cross-site POSTs; reject any mismatch.
  return !origin || new URL(origin).host === request.headers.get("host");
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/owner/properties/[id]/photos">) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.role !== "owner" && user.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!(await allow("photoUpload", user.id))) {
    return NextResponse.json({ error: "rateLimited" }, { status: 429, headers: { "Retry-After": "60" } });
  }

  const { id } = await ctx.params;
  const property = await getEditableProperty(user, id);
  if (!property) return NextResponse.json({ error: "notFound" }, { status: 404 });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > LIMITS.photoBytes * MAX_FILES_PER_REQUEST) {
    return NextResponse.json({ error: "tooLarge" }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const files = form.getAll("files").filter((f): f is File => f instanceof File).slice(0, MAX_FILES_PER_REQUEST);
  if (!files.length) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const db = getDb();
  const [{ count, maxOrder, hasCover } = { count: 0, maxOrder: -1, hasCover: false }] = await db.execute<{
    count: number;
    maxOrder: number;
    hasCover: boolean;
  }>(sql`
    SELECT count(*)::int AS count, coalesce(max(sort_order), -1)::int AS "maxOrder", coalesce(bool_or(is_cover), false) AS "hasCover"
    FROM property_images WHERE property_id = ${id}`);

  const storage = getStorage();
  const errors: UploadError[] = [];
  let added = 0;
  let order = maxOrder;
  let coverSet = hasCover;

  for (const file of files) {
    if (count + added >= LIMITS.photosPerListing) {
      errors.push({ name: file.name, error: "limit" });
      continue;
    }
    if (file.size > LIMITS.photoBytes) {
      errors.push({ name: file.name, error: "tooLarge" });
      continue;
    }
    let webp: Buffer;
    try {
      const input = Buffer.from(await file.arrayBuffer());
      const image = sharp(input, { limitInputPixels: 80_000_000, failOn: "error" });
      const meta = await image.metadata();
      if (!meta.format || !ACCEPTED_FORMATS.has(meta.format)) throw new Error("format");
      webp = await image
        .rotate() // apply EXIF orientation before it is stripped
        .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
    } catch {
      errors.push({ name: file.name, error: "notImage" });
      continue;
    }

    const key = `properties/${id}/${randomUUID()}.webp`;
    try {
      await storage.put(key, webp, "image/webp");
      await db.insert(propertyImages).values({
        propertyId: id,
        url: storage.publicUrl(key),
        sortOrder: ++order,
        isCover: !coverSet,
      });
      coverSet = true;
      added++;
    } catch (err) {
      log.error("photo.store_failed", { err });
      await storage.delete(key).catch(() => undefined);
      errors.push({ name: file.name, error: "server" });
    }
  }

  if (added) await db.execute(sql`UPDATE properties SET updated_at = now() WHERE id = ${id}`);
  return NextResponse.json({ added, errors }, { status: added || !errors.length ? 200 : 422 });
}
