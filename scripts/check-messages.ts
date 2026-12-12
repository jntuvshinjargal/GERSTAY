/**
 * Fails if any locale file is missing a key that exists in another locale.
 * Run: npm run i18n:check
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const locales = ["en", "mn", "zh"] as const;
type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === "string" ? [path] : flatten(value, path);
  });
}

const keys = Object.fromEntries(
  locales.map((l) => {
    const json = JSON.parse(
      readFileSync(join(process.cwd(), "messages", `${l}.json`), "utf8"),
    ) as Tree;
    return [l, new Set(flatten(json))];
  }),
) as Record<(typeof locales)[number], Set<string>>;

const all = new Set(locales.flatMap((l) => [...keys[l]]));
let missing = 0;
for (const l of locales) {
  for (const key of all) {
    if (!keys[l].has(key)) {
      console.error(`✗ messages/${l}.json is missing "${key}"`);
      missing++;
    }
  }
}
if (missing) process.exit(1);
console.log(`✓ ${all.size} keys present in ${locales.join(", ")}`);
