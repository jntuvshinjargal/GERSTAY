// Mongolian Cyrillic → Latin (common romanisation, simplified to ASCII).
const cyrillic: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "i",
  к: "k", л: "l", м: "m", н: "n", о: "o", ө: "u", п: "p", р: "r", с: "s", т: "t", у: "u",
  ү: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "y", ь: "", э: "e",
  ю: "yu", я: "ya",
};

/** URL-safe base for a slug: "Хөвсгөл Lake Camp" → "khuvsgul-lake-camp". May be "". */
export function slugBase(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[а-яёөү]/g, (c) => cyrillic[c] ?? "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/** Slug with a random suffix so names never collide: "khuvsgul-lake-camp-7k2q". */
export function makeSlug(name: string): string {
  const suffix = crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36).padStart(6, "0").slice(-6);
  const base = slugBase(name);
  return base ? `${base}-${suffix}` : `stay-${suffix}`;
}
