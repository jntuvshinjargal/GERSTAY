import { getStorage, isValidMediaKey } from "@/server/storage";

// Serves files from the local media driver. Keys contain a random UUID and
// are never overwritten, so responses can be cached forever.

const types: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" };

export async function GET(_request: Request, ctx: RouteContext<"/media/[...key]">) {
  const { key: parts } = await ctx.params;
  const key = parts.join("/");
  if (!isValidMediaKey(key)) return new Response("Not found", { status: 404 });
  const body = await getStorage().get(key);
  if (!body) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": types[key.split(".").pop()!] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
