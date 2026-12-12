import maplibregl, { type StyleSpecification } from "maplibre-gl";
import { MONGOLIA_BOUNDS } from "@/lib/aimags";

// Shared MapLibre setup for every map on the site. With a tile provider
// configured (NEXT_PUBLIC_MAP_STYLE, or NEXT_PUBLIC_MAPTILER_KEY) maps use its
// light and dark styles. Without one they fall back to a self-hosted outline
// of Mongolia with its main lakes and rivers (Natural Earth, public domain,
// public/geo), which needs no network and no key: good for development and
// for keeping the map useful when the provider is down.

const mapTilerKey = process.env.NEXT_PUBLIC_MAPTILER_KEY;
const customStyle = process.env.NEXT_PUBLIC_MAP_STYLE;

export const isOfflineMap = !customStyle && !mapTilerKey;

const palette = {
  light: { outside: "#dbe7f0", land: "#f8fbfd", border: "#1d6a96", water: "#a9d3ee" },
  dark: { outside: "#07101c", land: "#11223a", border: "#5aaee0", water: "#1f4f78" },
};

function offlineStyle(dark: boolean): StyleSpecification {
  const c = dark ? palette.dark : palette.light;
  return {
    version: 8,
    sources: {
      mongolia: {
        type: "geojson",
        data: new URL("/geo/mongolia.json", window.location.origin).href,
        attribution: "Natural Earth",
      },
      water: { type: "geojson", data: new URL("/geo/water.json", window.location.origin).href },
    },
    layers: [
      { id: "outside", type: "background", paint: { "background-color": c.outside } },
      { id: "land", type: "fill", source: "mongolia", paint: { "fill-color": c.land } },
      {
        id: "rivers",
        type: "line",
        source: "water",
        filter: ["==", ["get", "kind"], "river"],
        paint: { "line-color": c.water, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.8, 9, 2] },
      },
      { id: "lakes", type: "fill", source: "water", filter: ["==", ["get", "kind"], "lake"], paint: { "fill-color": c.water } },
      { id: "border", type: "line", source: "mongolia", paint: { "line-color": c.border, "line-width": 1.5, "line-opacity": 0.6 } },
    ],
  };
}

export function mapStyle(dark: boolean): StyleSpecification | string {
  if (customStyle) return customStyle;
  if (mapTilerKey) {
    const id = dark ? "dataviz-dark" : "dataviz";
    return `https://api.maptiler.com/maps/${id}/style.json?key=${encodeURIComponent(mapTilerKey)}`;
  }
  return offlineStyle(dark);
}

/** Whether this browser can draw maps at all. */
export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

const isDark = () => document.documentElement.classList.contains("dark");

export const mongoliaBounds: [[number, number], [number, number]] = [
  [MONGOLIA_BOUNDS.minLng, MONGOLIA_BOUNDS.minLat],
  [MONGOLIA_BOUNDS.maxLng, MONGOLIA_BOUNDS.maxLat],
];

/**
 * A map in `container` that follows the site's light/dark theme. Throws when
 * the browser has no WebGL; callers show a fallback.
 */
export function createMap(
  container: HTMLElement,
  options: Omit<maplibregl.MapOptions, "container" | "style"> = {},
): maplibregl.Map {
  let dark = isDark();
  const map = new maplibregl.Map({
    container,
    style: mapStyle(dark),
    bounds: mongoliaBounds,
    fitBoundsOptions: { padding: 24 },
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    renderWorldCopies: false,
    ...options,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

  // The theme toggle flips the `dark` class on <html>; swap styles to match.
  // Markers are DOM elements, so they survive the style change.
  const observer = new MutationObserver(() => {
    if (isDark() !== dark) {
      dark = isDark();
      map.setStyle(mapStyle(dark));
    }
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  // MapLibre only tracks window resizes. Containers also change size when a
  // sidebar collapses or a lazy layout settles, which left the canvas covering
  // part of the box.
  const sizer = new ResizeObserver(() => map.resize());
  sizer.observe(container);

  const remove = map.remove.bind(map);
  map.remove = () => {
    observer.disconnect();
    sizer.disconnect();
    remove();
  };
  return map;
}

/** Fits the map to points, or to Mongolia when there are none. */
export function fitPoints(map: maplibregl.Map, points: [number, number][], animate = false, maxZoom = 9) {
  if (!points.length) {
    map.fitBounds(mongoliaBounds, { padding: 24, animate });
    return;
  }
  const bounds = new maplibregl.LngLatBounds(points[0], points[0]);
  for (const p of points) bounds.extend(p);
  map.fitBounds(bounds, { padding: 64, maxZoom, animate });
}
