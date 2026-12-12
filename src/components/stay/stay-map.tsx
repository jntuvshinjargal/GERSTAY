"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { createMap, fitPoints, hasWebGL } from "@/components/map/base-map";

export type StayMapSpot = { id: string; name: string; lat: number; lng: number };

/** The stay's pin and nearby scenic spots. */
export default function StayMap({
  lat,
  lng,
  name,
  spots,
  labels,
}: {
  lat: number;
  lng: number;
  name: string;
  spots: StayMapSpot[];
  labels: { region: string; unavailable: string };
}) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => !hasWebGL());

  // Re-rendering with equal spots (e.g. after a date change) keeps the map.
  const spotsKey = JSON.stringify(spots);

  useEffect(() => {
    if (!container.current || failed) return;
    const spots = JSON.parse(spotsKey) as StayMapSpot[];
    let map: maplibregl.Map;
    try {
      map = createMap(container.current, { cooperativeGestures: true });
    } catch (err) {
      console.warn("[map] WebGL unavailable:", err);
      queueMicrotask(() => setFailed(true));
      return;
    }
    const home = document.createElement("div");
    home.className = "map-home";
    home.setAttribute("role", "img");
    home.setAttribute("aria-label", name);
    new maplibregl.Marker({ element: home, anchor: "bottom" }).setLngLat([lng, lat]).addTo(map);

    for (const spot of spots) {
      const el = document.createElement("div");
      el.className = "map-spot";
      el.title = spot.name;
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", spot.name);
      const label = document.createElement("span");
      label.textContent = spot.name;
      el.append(label);
      new maplibregl.Marker({ element: el, anchor: "left", offset: [-6, 0] }).setLngLat([spot.lng, spot.lat]).addTo(map);
    }

    if (spots.length) fitPoints(map, [[lng, lat], ...spots.map((s) => [s.lng, s.lat] as [number, number])]);
    else map.jumpTo({ center: [lng, lat], zoom: 7 });
    return () => map.remove();
  }, [lat, lng, name, spotsKey, failed]);

  if (failed) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-border bg-surface p-6 text-center text-sm text-muted">
        {labels.unavailable}
      </div>
    );
  }
  return (
    <div
      ref={container}
      role="region"
      aria-label={labels.region}
      className="h-full overflow-hidden rounded-2xl border border-border bg-surface-muted"
    />
  );
}
