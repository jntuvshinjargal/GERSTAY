/**
 * Scenic spots from OpenStreetMap.
 *
 *   npm run spots:fetch   asks the Overpass API for notable natural and
 *                         historic places in Mongolia and saves them to
 *                         scripts/data/osm-spots.json (commit the file)
 *
 * `npm run db:seed` then loads that file after the curated spots, so seeding
 * never depends on Overpass being up. Curated spots win: an OSM place close to
 * a curated one of the same kind is skipped.
 *
 * Data © OpenStreetMap contributors, ODbL 1.0 (credited on the explore page).
 */
import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";

export type OsmSpot = {
  id: string; // "node/123", "way/456", "relation/789"
  lat: number;
  lng: number;
  category: "lake" | "mountain" | "waterfall" | "desert" | "hot_spring" | "historic" | "viewpoint" | "national_park";
  name: { en?: string; mn?: string; zh?: string };
  elevation?: number;
  wikidata?: string;
};

const DATA_FILE = path.join(__dirname, "data", "osm-spots.json");
const OVERPASS_URL = process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter";

// Notable features only: peaks, volcanoes, lakes and monuments need a Wikidata
// link (a decent proxy for "worth a detour"); waterfalls, springs, viewpoints,
// dunes and protected areas need a name.
const QUERY = `
[out:json][timeout:180];
area["ISO3166-1"="MN"][admin_level=2]->.mn;
(
  node["natural"~"^(peak|volcano)$"]["name"]["wikidata"](area.mn);
  nwr["natural"="waterfall"]["name"](area.mn);
  nwr["natural"="hot_spring"]["name"](area.mn);
  nwr["tourism"="viewpoint"]["name"](area.mn);
  nwr["natural"="water"]["water"="lake"]["name"]["wikidata"](area.mn);
  nwr["natural"~"^(sand|dune)$"]["name"](area.mn);
  nwr["historic"~"^(monument|archaeological_site|monastery|ruins|castle|memorial)$"]["name"]["wikidata"](area.mn);
  nwr["amenity"="monastery"]["name"]["wikidata"](area.mn);
  nwr["boundary"~"^(national_park|protected_area)$"]["name"]["wikidata"](area.mn);
);
out center tags;`;

type Element = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

function categoryOf(t: Record<string, string>): OsmSpot["category"] | null {
  if (t.natural === "peak" || t.natural === "volcano") return "mountain";
  if (t.natural === "waterfall") return "waterfall";
  if (t.natural === "hot_spring") return "hot_spring";
  if (t.tourism === "viewpoint") return "viewpoint";
  if (t.natural === "water") return "lake";
  if (t.natural === "sand" || t.natural === "dune") return "desert";
  if (t.boundary === "national_park" || t.boundary === "protected_area") return "national_park";
  if (t.historic || t.amenity === "monastery") return "historic";
  return null;
}

const cyrillic = /[Ѐ-ӿ]/;
const han = /[一-鿿]/;

function namesOf(t: Record<string, string>): OsmSpot["name"] {
  const local = t.name ?? "";
  const name: OsmSpot["name"] = {
    en: t["name:en"] ?? t.int_name ?? (!cyrillic.test(local) && !han.test(local) ? local || undefined : undefined),
    mn: t["name:mn"] ?? (cyrillic.test(local) ? local : undefined),
    zh: t["name:zh-Hans"] ?? t["name:zh"],
  };
  return Object.fromEntries(Object.entries(name).filter(([, v]) => v && v.trim())) as OsmSpot["name"];
}

export function parseOverpass(elements: Element[]): OsmSpot[] {
  const out: OsmSpot[] = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const category = categoryOf(t);
    const name = namesOf(t);
    if (lat == null || lng == null || !category || !Object.keys(name).length) continue;
    const ele = Number.parseFloat(t.ele ?? "");
    out.push({
      id: `${el.type}/${el.id}`,
      lat: Math.round(lat * 1e5) / 1e5,
      lng: Math.round(lng * 1e5) / 1e5,
      category,
      name,
      ...(Number.isFinite(ele) ? { elevation: Math.round(ele) } : {}),
      ...(t.wikidata ? { wikidata: t.wikidata } : {}),
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export function readOsmSpots(): OsmSpot[] {
  if (!fs.existsSync(DATA_FILE)) return [];
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")).spots as OsmSpot[];
}

/** Big features (lakes, parks) are matched to curated spots from further away. */
const dedupeKm: Record<OsmSpot["category"], number> = {
  lake: 25,
  national_park: 40,
  mountain: 5,
  waterfall: 3,
  desert: 25,
  hot_spring: 3,
  historic: 3,
  viewpoint: 2,
};

type Exec = { execute: (q: ReturnType<typeof sql>) => Promise<unknown> };

/** Loads the saved OSM spots, skipping ones a curated spot already covers. Returns how many were added. */
export async function importOsmSpots(db: Exec, spots: OsmSpot[] = readOsmSpots()): Promise<number> {
  let added = 0;
  for (const s of spots) {
    const rows = (await db.execute(sql`
      WITH dup AS (
        SELECT 1 FROM scenic_spots c
        WHERE c.source = 'curated'
          AND (c.category = ${s.category}::spot_category OR ${s.category} IN ('lake', 'national_park', 'desert'))
          AND ST_DWithin(c.location::geography, ST_SetSRID(ST_MakePoint(${s.lng}, ${s.lat}), 4326)::geography, ${dedupeKm[s.category] * 1000})
      ), ins AS (
        INSERT INTO scenic_spots (location, category, source, external_id)
        SELECT ST_SetSRID(ST_MakePoint(${s.lng}, ${s.lat}), 4326), ${s.category}::spot_category, 'osm', ${s.id}
        WHERE NOT EXISTS (SELECT 1 FROM dup)
        ON CONFLICT (source, external_id) DO UPDATE SET location = EXCLUDED.location, category = EXCLUDED.category
        RETURNING id
      )
      SELECT id FROM ins`)) as { id: string }[];
    const id = rows[0]?.id;
    if (!id) continue;
    added++;
    for (const [locale, name] of Object.entries(s.name)) {
      await db.execute(sql`
        INSERT INTO scenic_spot_translations (spot_id, locale, name)
        VALUES (${id}, ${locale}::locale, ${name})
        ON CONFLICT (spot_id, locale) DO UPDATE SET name = EXCLUDED.name`);
    }
  }
  return added;
}

async function fetchFromOverpass() {
  console.log(`Querying ${OVERPASS_URL} … (this can take a minute)`);
  const res = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "gerstay-spot-import/1.0" },
    body: new URLSearchParams({ data: QUERY }),
    signal: AbortSignal.timeout(240_000),
  });
  if (!res.ok) throw new Error(`Overpass answered HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { elements: Element[]; osm3s?: { timestamp_osm_base?: string } };
  const spots = parseOverpass(json.elements);
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(
    DATA_FILE,
    JSON.stringify(
      {
        source: "OpenStreetMap via Overpass API",
        license: "ODbL 1.0, © OpenStreetMap contributors",
        osmTimestamp: json.osm3s?.timestamp_osm_base ?? null,
        spots,
      },
      null,
      1,
    ) + "\n",
  );
  const byCategory = spots.reduce<Record<string, number>>((acc, s) => ((acc[s.category] = (acc[s.category] ?? 0) + 1), acc), {});
  console.log(`✓ saved ${spots.length} spots to ${path.relative(process.cwd(), DATA_FILE)}`, byCategory);
}

if (require.main === module) {
  fetchFromOverpass().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
