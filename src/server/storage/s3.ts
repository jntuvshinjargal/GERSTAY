import { createHash, createHmac } from "node:crypto";
import type { MediaStorage } from "./index";

/**
 * S3-compatible object storage (Amazon S3, Cloudflare R2, MinIO, Backblaze
 * B2...) with AWS Signature Version 4, using only node:crypto.
 *
 *   S3_ENDPOINT        https://<account>.r2.cloudflarestorage.com, or empty for AWS
 *   S3_REGION          "auto" for R2, e.g. "ap-northeast-2" for AWS (default us-east-1)
 *   S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
 *   MEDIA_PUBLIC_URL   public base URL of the bucket (custom domain or CDN)
 *
 * Objects are written once under random keys and served by the bucket's
 * public URL with a one-year immutable cache header.
 */
export type S3Config = {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl: string;
};

// Headers proxies may rewrite; AWS's own signer leaves them unsigned too.
const UNSIGNED = new Set(["cache-control", "user-agent", "expect", "connection"]);
const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();
// RFC 3986 encoding, as SigV4 requires (keep "/" in paths).
const encode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function s3ConfigFromEnv(env: Record<string, string | undefined> = process.env): S3Config {
  const need = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`MEDIA_DRIVER=s3 needs ${k}`);
    return v;
  };
  return {
    endpoint: env.S3_ENDPOINT || undefined,
    region: env.S3_REGION || "us-east-1",
    bucket: need("S3_BUCKET"),
    accessKeyId: need("S3_ACCESS_KEY_ID"),
    secretAccessKey: need("S3_SECRET_ACCESS_KEY"),
    publicUrl: need("MEDIA_PUBLIC_URL").replace(/\/$/, ""),
  };
}

/** Object URL: path-style on a custom endpoint, virtual-hosted on AWS. */
export function objectUrl(c: S3Config, key: string): URL {
  const path = key.split("/").map(encode).join("/");
  if (c.endpoint) return new URL(`${c.endpoint.replace(/\/$/, "")}/${encode(c.bucket)}/${path}`);
  return new URL(`https://${c.bucket}.s3.${c.region}.amazonaws.com/${path}`);
}

/** Signs a request (headers only, no query string), returning the headers to send. */
export function signRequest(
  c: S3Config,
  method: string,
  url: URL,
  headers: Record<string, string>,
  body: Buffer | string = "",
  now = new Date(),
): Record<string, string> {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = sha256(body);
  const all: Record<string, string> = {
    ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v.trim()])),
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  const names = Object.keys(all).filter((n) => !UNSIGNED.has(n)).sort();
  const canonical = [
    method,
    url.pathname,
    "",
    ...names.map((n) => `${n}:${all[n]}`),
    "",
    names.join(";"),
    payloadHash,
  ].join("\n");
  const scope = `${date}/${c.region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonical)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${c.secretAccessKey}`, date), c.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", key).update(toSign).digest("hex");
  // fetch sets Host itself.
  const send = Object.fromEntries(Object.entries(all).filter(([k]) => k !== "host"));
  return {
    ...send,
    authorization: `AWS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`,
  };
}

export function s3Storage(c: S3Config, fetchImpl: typeof fetch = fetch): MediaStorage {
  const call = async (method: string, key: string, body?: Buffer, headers: Record<string, string> = {}) => {
    const url = objectUrl(c, key);
    const res = await fetchImpl(url, {
      method,
      headers: signRequest(c, method, url, headers, body ?? ""),
      body: body ? new Uint8Array(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    return res;
  };
  return {
    async put(key, body, contentType) {
      const res = await call("PUT", key, body, { "content-type": contentType, "cache-control": "public, max-age=31536000, immutable" });
      if (!res.ok) throw new Error(`S3 PUT ${key} failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    },
    async get(key) {
      const res = await call("GET", key);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`S3 GET ${key} failed: ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
    async delete(key) {
      const res = await call("DELETE", key);
      if (!res.ok && res.status !== 404) throw new Error(`S3 DELETE ${key} failed: ${res.status}`);
    },
    publicUrl: (key) => `${c.publicUrl}/${key}`,
  };
}
