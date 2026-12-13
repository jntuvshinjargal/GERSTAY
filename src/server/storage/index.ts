import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { s3ConfigFromEnv, s3Storage } from "./s3";

/**
 * Where uploaded media lives. Keys look like "properties/<uuid>/<random>.webp".
 *
 * - "local" (default): files under MEDIA_DIR (default ./storage), served by
 *   the /media/[...key] route. Fine for development and single-server installs.
 * - "s3": S3-compatible object storage (S3, Cloudflare R2, MinIO), see ./s3.ts.
 *   Photos are then served straight from MEDIA_PUBLIC_URL (a CDN or bucket
 *   domain), so any number of app servers share them.
 */
export interface MediaStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
  publicUrl(key: string): string;
}

const KEY_RE = /^[a-z0-9]+(?:\/[a-z0-9-]+)*\/[a-z0-9-]+\.(?:webp|jpg|png)$/;

/** Rejects anything that is not a plain key we generated (no "..", no absolute paths). */
export const isValidMediaKey = (key: string) => KEY_RE.test(key);

function localStorage(): MediaStorage {
  const root = path.resolve(/*turbopackIgnore: true*/ process.env.MEDIA_DIR || path.join(process.cwd(), "storage"));
  const file = (key: string) => {
    if (!isValidMediaKey(key)) throw new Error(`Invalid media key: ${key}`);
    const full = path.resolve(root, key);
    if (!full.startsWith(root + path.sep)) throw new Error(`Invalid media key: ${key}`);
    return full;
  };
  return {
    async put(key, body) {
      const full = file(key);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, body);
    },
    async get(key) {
      try {
        return await readFile(file(key));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },
    async delete(key) {
      await rm(file(key), { force: true });
    },
    publicUrl: (key) => `/media/${key}`,
  };
}

let storage: MediaStorage | undefined;

export function getStorage(): MediaStorage {
  if (storage) return storage;
  const driver = process.env.MEDIA_DRIVER || "local";
  if (driver === "local") return (storage = localStorage());
  if (driver === "s3") return (storage = s3Storage(s3ConfigFromEnv()));
  throw new Error(`MEDIA_DRIVER="${driver}" is not supported. Use "local" or "s3".`);
}

/** Key from a public URL we issued (either driver), or null for foreign URLs. */
export function keyFromUrl(url: string, publicBase = process.env.MEDIA_PUBLIC_URL): string | null {
  const base = publicBase?.replace(/\/$/, "");
  const key = url.startsWith("/media/")
    ? url.slice("/media/".length)
    : base && url.startsWith(base + "/")
      ? url.slice(base.length + 1)
      : null;
  return key && isValidMediaKey(key) ? key : null;
}
