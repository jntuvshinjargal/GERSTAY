import { z } from "zod";
import { aimagCodes, MONGOLIA_BOUNDS } from "@/lib/aimags";

// Shared by server actions (authoritative validation) and forms (limits and
// option lists). Error codes map to messages under "Listing.errors.*".

export const propertyTypes = ["ger_camp", "hotel", "guesthouse", "hostel", "lodge", "homestay"] as const;
export type PropertyType = (typeof propertyTypes)[number];

export const cancellationPolicies = ["flexible", "moderate", "strict"] as const;
export type CancellationPolicy = (typeof cancellationPolicies)[number];
export const contentLocales = ["en", "mn", "zh"] as const;
export type ContentLocale = (typeof contentLocales)[number];

export const bedTypes = ["single", "double", "queen", "king", "bunk", "sofa"] as const;
export type BedType = (typeof bedTypes)[number];

export const listingStatuses = ["draft", "pending_review", "published", "suspended"] as const;
export type ListingStatus = (typeof listingStatuses)[number];

export const LIMITS = {
  name: 120,
  shortDescription: 200,
  description: 5000,
  houseRules: 2000,
  address: 200,
  place: 80,
  roomName: 80,
  maxGuests: 30,
  totalUnits: 300,
  maxPriceMnt: 50_000_000,
  minNights: 30,
  bedsPerType: 20,
  photosPerListing: 24,
  photoBytes: 15 * 1024 * 1024,
  calendarSpanDays: 366,
  calendarHorizonDays: 548, // ~18 months ahead
} as const;

/** Form value → trimmed string, or undefined when blank. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "tooLong")
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

/** Form value → integer; blank → null. */
const optionalInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number("invalid").int("invalid").min(min, "range").max(max, "range").nullable(),
  );

const requiredInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z.number("required").int("invalid").min(min, "range").max(max, "range"),
  );

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "invalid");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "invalid");

export const createListingSchema = z.object({
  type: z.enum(propertyTypes, "required"),
  name: z.string().trim().min(2, "required").max(LIMITS.name, "tooLong"),
  aimag: z.enum(aimagCodes, "required"),
});

export const detailsSchema = z
  .object({
    type: z.enum(propertyTypes, "required"),
    starRating: optionalInt(1, 5),
    aimag: z.enum(aimagCodes, "required"),
    soum: optionalText(LIMITS.place),
    city: optionalText(LIMITS.place),
    addressLine: optionalText(LIMITS.address),
    lat: z.preprocess(
      (v) => (v === "" || v == null ? undefined : Number(v)),
      z.number("required").min(MONGOLIA_BOUNDS.minLat, "outsideMongolia").max(MONGOLIA_BOUNDS.maxLat, "outsideMongolia"),
    ),
    lng: z.preprocess(
      (v) => (v === "" || v == null ? undefined : Number(v)),
      z.number("required").min(MONGOLIA_BOUNDS.minLng, "outsideMongolia").max(MONGOLIA_BOUNDS.maxLng, "outsideMongolia"),
    ),
    seasonal: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
    seasonStartMonth: optionalInt(1, 12),
    seasonEndMonth: optionalInt(1, 12),
    checkInTime: time,
    checkOutTime: time,
    cancellationPolicy: z.enum(cancellationPolicies, "required"),
    amenityIds: z.array(z.coerce.number().int().positive()).max(100).default([]),
  })
  .superRefine((v, ctx) => {
    if (!v.seasonal) return;
    if (v.seasonStartMonth == null) ctx.addIssue({ code: "custom", path: ["seasonStartMonth"], message: "required" });
    if (v.seasonEndMonth == null) ctx.addIssue({ code: "custom", path: ["seasonEndMonth"], message: "required" });
  })
  .transform((v) => ({
    ...v,
    seasonStartMonth: v.seasonal ? v.seasonStartMonth : null,
    seasonEndMonth: v.seasonal ? v.seasonEndMonth : null,
  }));

/** One locale's text. All blank = remove that translation. */
export const contentSchema = z
  .object({
    name: z.string().trim().max(LIMITS.name, "tooLong"),
    shortDescription: optionalText(LIMITS.shortDescription),
    description: optionalText(LIMITS.description),
    houseRules: optionalText(LIMITS.houseRules),
  })
  .superRefine((v, ctx) => {
    const hasOther = v.shortDescription || v.description || v.houseRules;
    if (v.name.length === 0 && hasOther) ctx.addIssue({ code: "custom", path: ["name"], message: "required" });
    if (v.name.length === 1) ctx.addIssue({ code: "custom", path: ["name"], message: "required" });
  });

export const roomSchema = z
  .object({
    name_en: optionalText(LIMITS.roomName),
    name_mn: optionalText(LIMITS.roomName),
    name_zh: optionalText(LIMITS.roomName),
    maxGuests: requiredInt(1, LIMITS.maxGuests),
    totalUnits: requiredInt(1, LIMITS.totalUnits),
    basePriceMnt: requiredInt(0, LIMITS.maxPriceMnt),
    minNights: requiredInt(1, LIMITS.minNights),
    beds_single: optionalInt(0, LIMITS.bedsPerType),
    beds_double: optionalInt(0, LIMITS.bedsPerType),
    beds_queen: optionalInt(0, LIMITS.bedsPerType),
    beds_king: optionalInt(0, LIMITS.bedsPerType),
    beds_bunk: optionalInt(0, LIMITS.bedsPerType),
    beds_sofa: optionalInt(0, LIMITS.bedsPerType),
    isActive: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  })
  .superRefine((v, ctx) => {
    if (!v.name_en && !v.name_mn && !v.name_zh) {
      ctx.addIssue({ code: "custom", path: ["name_en"], message: "nameOneLocale" });
    }
  })
  .transform((v) => ({
    names: { en: v.name_en, mn: v.name_mn, zh: v.name_zh },
    maxGuests: v.maxGuests,
    totalUnits: v.totalUnits,
    basePriceMnt: v.basePriceMnt,
    minNights: v.minNights,
    isActive: v.isActive,
    bedConfig: bedTypes
      .map((type) => ({ type, count: v[`beds_${type}`] ?? 0 }))
      .filter((b) => b.count > 0),
  }));

export const calendarActions = ["setPrice", "clearPrice", "close", "open", "setUnits"] as const;
export type CalendarAction = (typeof calendarActions)[number];

export const calendarSchema = z
  .object({
    from: isoDate,
    to: isoDate,
    action: z.enum(calendarActions, "invalid"),
    priceMnt: optionalInt(0, LIMITS.maxPriceMnt),
    units: optionalInt(0, LIMITS.totalUnits),
  })
  .superRefine((v, ctx) => {
    if (v.to < v.from) ctx.addIssue({ code: "custom", path: ["to"], message: "invalid" });
    if (v.action === "setPrice" && v.priceMnt == null) ctx.addIssue({ code: "custom", path: ["priceMnt"], message: "required" });
    if (v.action === "setUnits" && v.units == null) ctx.addIssue({ code: "custom", path: ["units"], message: "required" });
  });

export type FieldErrors = Record<string, string>;

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: string; fieldErrors?: FieldErrors };

/** Zod issues → { field: errorCode }, first issue per field wins. */
export function toFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    if (out[key]) continue;
    const known = ["required", "invalid", "tooLong", "range", "outsideMongolia", "nameOneLocale"];
    out[key] = known.includes(issue.message)
      ? issue.message
      : issue.code === "too_big"
        ? "tooLong"
        : issue.code === "too_small"
          ? "required"
          : "invalid";
  }
  return out;
}

/** FormData → plain object; repeated keys (checkbox groups) become arrays. */
export function formDataToObject(formData: FormData, arrayKeys: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const values = formData.getAll(key).filter((v): v is string => typeof v === "string");
    out[key] = arrayKeys.includes(key) ? values : values[0];
  }
  for (const key of arrayKeys) out[key] ??= [];
  return out;
}
