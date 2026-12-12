"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createMap, fitPoints, hasWebGL } from "@/components/map/base-map";

export type ExploreMapStay = { id: string; name: string; lat: number; lng: number; pin: string; href: string };
export type ExploreMapSpot = { id: string; name: string; lat: number; lng: number; href: string; labelled: boolean; active?: boolean };
export type ExploreMapOrigin = { lat: number; lng: number; label: string; kind: "you" | "place" };

/** Stays (price pins), scenic spots (dots) and the starting point. Clicking a marker opens it. */
export default function ExploreMap({
  origin,
  stays,
  spots,
  labels,
}: {
  origin: ExploreMapOrigin | null;
  stays: ExploreMapStay[];
  spots: ExploreMapSpot[];
  labels: { region: string; unavailable: string };
}) {
  const container = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [failed, setFailed] = useState(() => !hasWebGL());
  // Rebuild only when the content changes, not on every re-render.
  const key = JSON.stringify({ origin, stays, spots });

  useEffect(() => {
    if (!container.current || failed) return;
    const { origin, stays, spots } = JSON.parse(key) as { origin: ExploreMapOrigin | null; stays: ExploreMapStay[]; spots: ExploreMapSpot[] };
    let map: maplibregl.Map;
    try {
      map = createMap(container.current);
    } catch (err) {
      console.warn("[map] WebGL unavailable:", err);
      queueMicrotask(() => setFailed(true));
      return;
    }
    const open = (href: string) => (e: Event) => {
      e.stopPropagation();
      router.push(href);
    };

    for (const spot of spots) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `map-spot map-spot-button${spot.labelled || spot.active ? "" : " map-spot-quiet"}${spot.active ? " map-spot-active" : ""}`;
      el.title = spot.name;
      el.setAttribute("aria-label", spot.name);
      const label = document.createElement("span");
      label.textContent = spot.name;
      el.append(label);
      el.addEventListener("click", open(spot.href));
      new maplibregl.Marker({ element: el, anchor: "left", offset: [-6, 0] }).setLngLat([spot.lng, spot.lat]).addTo(map);
    }
    for (const stay of stays) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "map-pin";
      el.textContent = stay.pin;
      el.setAttribute("aria-label", `${stay.name}, ${stay.pin}`);
      el.addEventListener("click", open(stay.href));
      new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([stay.lng, stay.lat]).addTo(map);
    }
    if (origin) {
      const el = document.createElement("div");
      el.className = origin.kind === "you" ? "map-you" : "map-home";
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", origin.label);
      new maplibregl.Marker({ element: el, anchor: origin.kind === "you" ? "center" : "bottom" }).setLngLat([origin.lng, origin.lat]).addTo(map);
    }

    const points: [number, number][] = [
      ...(origin ? [[origin.lng, origin.lat] as [number, number]] : []),
      ...stays.map((s) => [s.lng, s.lat] as [number, number]),
      ...spots.map((s) => [s.lng, s.lat] as [number, number]),
    ];
    if (origin && points.length === 1) map.jumpTo({ center: [origin.lng, origin.lat], zoom: 7 });
    else fitPoints(map, points, false, 8);
    return () => map.remove();
  }, [key, failed, router]);

  if (failed) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-border bg-surface p-6 text-center text-sm text-muted">
        {labels.unavailable}
      </div>
    );
  }
  return <div ref={container} role="region" aria-label={labels.region} className="h-full overflow-hidden rounded-2xl border border-border bg-surface-muted" />;
}
