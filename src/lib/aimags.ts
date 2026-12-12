/** Mongolia's 21 aimags (provinces) plus the capital. Labels live in messages/*.json under "Aimag". */
export const aimagCodes = [
  "arkhangai",
  "bayan_ulgii",
  "bayankhongor",
  "bulgan",
  "darkhan_uul",
  "dornod",
  "dornogovi",
  "dundgovi",
  "govi_altai",
  "govisumber",
  "khentii",
  "khovd",
  "khuvsgul",
  "umnugovi",
  "orkhon",
  "uvurkhangai",
  "selenge",
  "sukhbaatar",
  "tuv",
  "uvs",
  "zavkhan",
  "ulaanbaatar",
] as const;

export type AimagCode = (typeof aimagCodes)[number];

export const isAimagCode = (value: string): value is AimagCode =>
  (aimagCodes as readonly string[]).includes(value);

/**
 * Approximate centre (aimag capital) of each aimag as [lat, lng]. A new
 * listing starts here until the host sets the exact location.
 */
export const aimagCenters: Record<AimagCode, readonly [number, number]> = {
  arkhangai: [47.475, 101.454],
  bayan_ulgii: [48.968, 89.962],
  bayankhongor: [46.194, 100.718],
  bulgan: [48.812, 103.535],
  darkhan_uul: [49.469, 105.967],
  dornod: [48.067, 114.536],
  dornogovi: [44.892, 110.14],
  dundgovi: [45.763, 106.271],
  govi_altai: [46.372, 96.258],
  govisumber: [46.361, 108.361],
  khentii: [47.321, 110.656],
  khovd: [48.006, 91.641],
  khuvsgul: [49.637, 100.162],
  umnugovi: [43.57, 104.425],
  orkhon: [49.034, 104.081],
  uvurkhangai: [46.263, 102.775],
  selenge: [50.232, 106.208],
  sukhbaatar: [46.681, 113.28],
  tuv: [47.707, 106.953],
  uvs: [49.981, 92.067],
  zavkhan: [47.742, 96.844],
  ulaanbaatar: [47.918, 106.917],
};

/** Generous bounding box around Mongolia, used to validate coordinates. */
export const MONGOLIA_BOUNDS = { minLat: 41.5, maxLat: 52.2, minLng: 87.7, maxLng: 120 } as const;
