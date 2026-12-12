import { aimagCodes, type AimagCode } from "@/lib/aimags";
import en from "../../../messages/en.json";
import mn from "../../../messages/mn.json";
import zh from "../../../messages/zh.json";

/** Lower-case, accents stripped: "Khövsgöl" → "khovsgol". Cyrillic and CJK pass through. */
export const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/**
 * Regions travellers search for that span or sit inside aimags. Keys are
 * folded keywords in all three languages.
 */
const regions: { keywords: string[]; aimags: AimagCode[] }[] = [
  { keywords: ["gobi", "govi", "говь", "戈壁"], aimags: ["umnugovi", "dundgovi", "dornogovi", "govi_altai", "bayankhongor"] },
  { keywords: ["terelj", "тэрэлж", "特勒吉"], aimags: ["tuv"] },
  { keywords: ["hustai", "khustai", "хустай", "胡斯台"], aimags: ["tuv"] },
  { keywords: ["orkhon valley", "орхоны хөндий", "鄂尔浑"], aimags: ["uvurkhangai", "arkhangai", "orkhon"] },
  { keywords: ["karakorum", "kharkhorin", "хархорин", "哈拉和林"], aimags: ["uvurkhangai"] },
  { keywords: ["white lake", "tsagaan nuur", "terkhiin", "тэрхийн", "白湖"], aimags: ["arkhangai"] },
  { keywords: ["altai", "алтай", "阿尔泰"], aimags: ["bayan_ulgii", "khovd", "govi_altai"] },
  { keywords: ["lake khovsgol", "khuvsgul", "hovsgol", "хөвсгөл", "库苏古尔"], aimags: ["khuvsgul"] },
  { keywords: ["ulan bator", "улаанбаатар", "乌兰巴托"], aimags: ["ulaanbaatar"] },
];

const labels = aimagCodes.map((code) => ({
  code,
  names: [en, mn, zh].map((m) => fold(m.Aimag[code])),
}));

/**
 * Aimags a free-text query refers to: matches aimag names in any UI language
 * and well-known regions. "Gobi" → the Gobi aimags, "Хөвсгөл" → khuvsgul.
 */
export function placeAimags(query: string): AimagCode[] {
  const q = fold(query);
  if (q.length < 2) return [];
  const found = new Set<AimagCode>();
  for (const { code, names } of labels) {
    if (names.some((n) => n.includes(q) || (q.length >= 4 && q.includes(n)))) found.add(code);
  }
  for (const r of regions) {
    if (r.keywords.some((k) => k.includes(q) || q.includes(k))) r.aimags.forEach((a) => found.add(a));
  }
  return [...found];
}
