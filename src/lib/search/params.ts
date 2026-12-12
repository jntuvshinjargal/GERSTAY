import { isAimagCode, type AimagCode } from "@/lib/aimags";
import { propertyTypes, type PropertyType } from "@/lib/listing/schemas";

// URL ⇄ search filters. Parsing is forgiving: anything malformed is dropped
// (a shared link with a typo still shows results) and only date problems are
// reported back, because silently ignoring dates would show wrong prices.

export const sortOptions = ["recommended", "price_asc", "price_desc", "rating", "distance"] as const;
export type SortOption = (typeof sortOptions)[number];

export const ratingOptions = [4, 4.5] as const;
export const PAGE_SIZE = 12;
export const MAX_NIGHTS = 30;
export const MAX_GUESTS = 30;
/** Most identical units one booking may take of a room type. */
export const MAX_UNITS = 10;

export type DateIssue = "past" | "order" | "tooLong" | "incomplete";

export type SearchFilters = {
  q: string | null;
  aimags: AimagCode[];
  types: PropertyType[];
  guests: number;
  checkIn: string | null;
  checkOut: string | null;
  nights: number | null;
  priceMin: number | null;
  priceMax: number | null;
  amenities: string[];
  rating: number | null;
  sort: SortOption;
  page: number;
  /** Map viewport [west, south, east, north]. */
  bbox: [number, number, number, number] | null;
  /** Origin for distance sorting [lat, lng]. */
  near: [number, number] | null;
  dateIssue: DateIssue | null;
};

type Raw = Record<string, string | string[] | undefined>;

const all = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const one = (v: string | string[] | undefined) => all(v)[0];

const int = (v: string | undefined, min: number, max: number) => {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (v: string | undefined): string | null => {
  if (!v || !ISO.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
};

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const floats = (v: string | undefined, count: number) => {
  if (!v) return null;
  const parts = v.split(",").map(Number);
  return parts.length === count && parts.every(Number.isFinite) ? parts : null;
};

/** Parses page searchParams. `today` is YYYY-MM-DD in Mongolia. */
export function parseSearchParams(raw: Raw, today: string): SearchFilters {
  const q = one(raw.q)?.trim().slice(0, 80) || null;

  let checkIn = validDate(one(raw.checkIn));
  let checkOut = validDate(one(raw.checkOut));
  let dateIssue: DateIssue | null = null;
  if (checkIn && checkOut) {
    const nights = daysBetween(checkIn, checkOut);
    if (checkIn < today) dateIssue = "past";
    else if (nights < 1) dateIssue = "order";
    else if (nights > MAX_NIGHTS) dateIssue = "tooLong";
  } else if (checkIn || checkOut) {
    dateIssue = "incomplete";
  }
  if (dateIssue) checkIn = checkOut = null;

  let priceMin = int(one(raw.priceMin), 0, 100_000_000);
  let priceMax = int(one(raw.priceMax), 0, 100_000_000);
  if (priceMin != null && priceMax != null && priceMin > priceMax) [priceMin, priceMax] = [priceMax, priceMin];

  const rating = Number(one(raw.rating));
  const sort = one(raw.sort) as SortOption;
  const bbox = floats(one(raw.bbox), 4);
  const near = floats(one(raw.near), 2);

  return {
    q,
    aimags: [...new Set(all(raw.aimag).filter(isAimagCode))],
    types: [...new Set(all(raw.type).filter((t): t is PropertyType => (propertyTypes as readonly string[]).includes(t)))],
    guests: int(one(raw.guests), 1, MAX_GUESTS) ?? 1,
    checkIn,
    checkOut,
    nights: checkIn && checkOut ? daysBetween(checkIn, checkOut) : null,
    priceMin,
    priceMax,
    amenities: [...new Set(all(raw.amenity).filter((a) => /^[a-z_]{2,40}$/.test(a)))].slice(0, 20),
    rating: (ratingOptions as readonly number[]).includes(rating) ? rating : null,
    sort: sortOptions.includes(sort) && (sort !== "distance" || near) ? sort : "recommended",
    page: int(one(raw.page), 1, 100) ?? 1,
    bbox:
      bbox && bbox[0]! >= -180 && bbox[2]! <= 180 && bbox[1]! >= -90 && bbox[3]! <= 90 && bbox[0]! < bbox[2]! && bbox[1]! < bbox[3]!
        ? (bbox as [number, number, number, number])
        : null,
    near: near && Math.abs(near[0]!) <= 90 && Math.abs(near[1]!) <= 180 ? (near as [number, number]) : null,
    dateIssue,
  };
}

export type SearchQuery = Record<string, string | string[]>;

/** Filters → URL query (defaults omitted), with optional overrides. */
export function toSearchQuery(f: SearchFilters, overrides: Partial<SearchFilters> = {}): SearchQuery {
  const v = { ...f, ...overrides };
  const out: SearchQuery = {};
  if (v.q) out.q = v.q;
  if (v.aimags.length) out.aimag = v.aimags;
  if (v.types.length) out.type = v.types;
  if (v.guests > 1) out.guests = String(v.guests);
  if (v.checkIn && v.checkOut) {
    out.checkIn = v.checkIn;
    out.checkOut = v.checkOut;
  }
  if (v.priceMin != null) out.priceMin = String(v.priceMin);
  if (v.priceMax != null) out.priceMax = String(v.priceMax);
  if (v.amenities.length) out.amenity = v.amenities;
  if (v.rating != null) out.rating = String(v.rating);
  if (v.sort !== "recommended") out.sort = v.sort;
  if (v.page > 1) out.page = String(v.page);
  if (v.bbox) out.bbox = v.bbox.map((n) => n.toFixed(4)).join(",");
  if (v.near) out.near = v.near.map((n) => n.toFixed(4)).join(",");
  return out;
}

/** Number of active narrowing filters (for the "Filters (3)" badge). */
export const activeFilterCount = (f: SearchFilters) =>
  f.aimags.length + f.types.length + f.amenities.length + (f.priceMin != null || f.priceMax != null ? 1 : 0) + (f.rating ? 1 : 0);

