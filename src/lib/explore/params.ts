import { isAimagCode, type AimagCode } from "@/lib/aimags";

// /explore URL ⇄ state. The starting point is one of: a shared location
// (`near`, rounded to ~1 km), a scenic spot (`spot`) or a province (`aimag`).

export const radiusOptions = [50, 100, 200, 400] as const;
export const DEFAULT_RADIUS = 200;

export type ExploreParams = {
  near: [number, number] | null;
  spot: string | null;
  aimag: AimagCode | null;
  radius: number;
  /** Set by "Show what's near me" links: ask for location once the page loads. */
  locate: boolean;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Rounds to 2 decimals (~1 km): precise positions never reach URLs, logs or caches. */
export const coarse = (n: number) => Math.round(n * 100) / 100;

export function parseExploreParams(raw: Raw): ExploreParams {
  const nearParts = one(raw.near)?.split(",").map(Number);
  const near =
    nearParts?.length === 2 && nearParts.every(Number.isFinite) && Math.abs(nearParts[0]!) <= 90 && Math.abs(nearParts[1]!) <= 180
      ? ([coarse(nearParts[0]!), coarse(nearParts[1]!)] as [number, number])
      : null;
  const spot = one(raw.spot);
  const aimag = one(raw.aimag);
  const radius = Number(one(raw.radius));
  return {
    near,
    spot: spot && UUID.test(spot) ? spot.toLowerCase() : null,
    aimag: aimag && isAimagCode(aimag) ? aimag : null,
    radius: (radiusOptions as readonly number[]).includes(radius) ? radius : DEFAULT_RADIUS,
    locate: one(raw.locate) === "1",
  };
}
