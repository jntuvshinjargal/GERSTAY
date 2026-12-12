import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Where uploaded media lives. Keys look like "properties/<uuid>/<random>.webp".
 *
 * - "local" (default): files under MEDIA_DIR (default ./storage), served by
 *   the /media/[...key] route. Fine for development and single-server installs.
 * - "s3": S3 / Cloudflare R2. Not implemented yet (phase 8); configuring it
 *   fails loudly rather than silently writing to local disk.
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
  throw new Error(`MEDIA_DRIVER="${driver}" is not supported yet. Use "local" (S3/R2 arrives in phase 8).`);
}

/** Key from a public URL we issued, or null for foreign URLs. */
export function keyFromUrl(url: string): string | null {
  const key = url.startsWith("/media/") ? url.slice("/media/".length) : null;
  return key && isValidMediaKey(key) ? key : null;
}
