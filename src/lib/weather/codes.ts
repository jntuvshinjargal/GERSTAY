// WMO weather interpretation codes (used by Open-Meteo) grouped into the
// conditions the UI distinguishes. Labels live in messages under "Weather.sky".

export const conditions = ["clear", "mostlyClear", "partlyCloudy", "overcast", "fog", "drizzle", "rain", "snow", "thunder"] as const;
export type Condition = (typeof conditions)[number];

export function conditionOf(code: number): Condition {
  if (code === 0) return "clear";
  if (code === 1) return "mostlyClear";
  if (code === 2) return "partlyCloudy";
  if (code === 3) return "overcast";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "thunder";
  return "overcast";
}

/** Conditions worth warning travellers about (dirt roads, river crossings, passes). */
export const severe = (code: number) => conditionOf(code) === "thunder" || code === 65 || code === 75 || code === 82 || code === 86;
