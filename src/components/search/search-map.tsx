"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createMap, fitPoints, hasWebGL } from "@/components/map/base-map";
import { HOVER_EVENT, emitHover, type HoverDetail } from "./hover-sync";
import { useSearch } from "./search-shell";

export type MapItem = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** Short price for the pin, e.g. "₮180K". */
  pin: string;
  /** Full price line for the popup. */
  price: string;
  /** Locale-prefixed stay URL. */
  href: string;
};

export type SearchMapLabels = { searchArea: string; unavailable: string; region: string };

export default function SearchMap({
  items,
  bbox,
  labels,
}: {
  items: MapItem[];
  bbox: [number, number, number, number] | null;
  labels: SearchMapLabels;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, { marker: maplibregl.Marker; el: HTMLButtonElement }>());
  const popup = useRef<maplibregl.Popup | null>(null);
  const router = useRouter();
  const { query, navigate } = useSearch();
  const [moved, setMoved] = useState(false);
  // Rendered on the client only (see search-map-lazy), so the check is safe here.
  const [failed, setFailed] = useState(() => !hasWebGL());

  // Create the map once.
  useEffect(() => {
    if (!container.current || failed) return;
    let map: maplibregl.Map;
    try {
      map = createMap(container.current, bbox ? { bounds: [[bbox[0], bbox[1]], [bbox[2], bbox[3]]] } : {});
    } catch (err) {
      console.warn("[map] WebGL unavailable:", err);
      queueMicrotask(() => setFailed(true));
      return;
    }
    mapRef.current = map;
    // Only moves the guest makes (drag, zoom) offer "Search this area".
    map.on("moveend", (e) => {
      if ((e as { originalEvent?: Event }).originalEvent) setMoved(true);
    });
    const allMarkers = markers.current;
    return () => {
      map.remove();
      mapRef.current = null;
      allMarkers.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the initial bbox only
  }, []);

  // Sync markers with the results.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const current = markers.current;
    const ids = new Set(items.map((i) => i.id));
    for (const [id, { marker }] of current) {
      if (!ids.has(id)) {
        marker.remove();
        current.delete(id);
      }
    }
    popup.current?.remove();

    for (const item of items) {
      const existing = current.get(item.id);
      if (existing) {
        existing.el.textContent = item.pin;
        existing.el.setAttribute("aria-label", pinLabel(item));
        existing.marker.setLngLat([item.lng, item.lat]);
        continue;
      }
      const el = document.createElement("button");
      el.type = "button";
      el.className = "map-pin";
      el.textContent = item.pin;
      el.setAttribute("aria-label", pinLabel(item));
      el.addEventListener("mouseenter", () => emitHover({ id: item.id, from: "map" }));
      el.addEventListener("mouseleave", () => emitHover({ id: null, from: "map" }));
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        openPopup(map, item);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([item.lng, item.lat]).addTo(map);
      current.set(item.id, { marker, el });
    }

    // A map-area search keeps the guest's view; anything else frames the results.
    if (!bbox) fitPoints(map, items.map((i) => [i.lng, i.lat]), map.loaded());
    setMoved(false);

    function openPopup(map: maplibregl.Map, item: MapItem) {
      const root = document.createElement("div");
      root.className = "map-popup";
      const link = document.createElement("a");
      link.href = item.href;
      link.textContent = item.name;
      link.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        router.push(item.href);
      });
      const price = document.createElement("p");
      price.textContent = item.price;
      root.append(link, price);
      popup.current?.remove();
      popup.current = new maplibregl.Popup({ offset: 28, closeButton: true, maxWidth: "240px" })
        .setLngLat([item.lng, item.lat])
        .setDOMContent(root)
        .addTo(map);
    }
  }, [items, bbox, router]);

  // Highlight the pin of the hovered card.
  useEffect(() => {
    const onHover = (e: Event) => {
      const { id, from } = (e as CustomEvent<HoverDetail>).detail;
      if (from !== "list") return;
      for (const [key, { el }] of markers.current) {
        const active = key === id;
        el.toggleAttribute("data-active", active);
        (el.parentElement ?? el).style.zIndex = active ? "10" : "";
      }
    };
    window.addEventListener(HOVER_EVENT, onHover);
    return () => window.removeEventListener(HOVER_EVENT, onHover);
  }, []);

  function searchArea() {
    const map = mapRef.current;
    if (!map) return;
    const b = map.getBounds();
    const clamp = (n: number, lim: number) => Math.max(-lim, Math.min(lim, n));
    const area = [clamp(b.getWest(), 180), clamp(b.getSouth(), 90), clamp(b.getEast(), 180), clamp(b.getNorth(), 90)];
    const next = { ...query, bbox: area.map((n) => n.toFixed(4)).join(",") };
    navigate(next);
  }

  if (failed) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-border bg-surface p-6 text-center text-sm text-muted">
        {labels.unavailable}
      </div>
    );
  }

  return (
    <div className="relative h-full overflow-hidden rounded-2xl border border-border bg-surface-muted">
      <div ref={container} role="region" aria-label={labels.region} className="h-full w-full" />
      {moved && (
        <button
          type="button"
          onClick={searchArea}
          className="absolute left-1/2 top-3 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm font-semibold text-foreground shadow-lift ring-1 ring-border transition-transform hover:scale-[1.02]"
        >
          <Search aria-hidden className="size-4" />
          {labels.searchArea}
        </button>
      )}
    </div>
  );
}

/** Spoken name of a price pin: starts with what the pin shows (WCAG 2.5.3), then the stay and exact price. */
function pinLabel(item: { pin: string; name: string; price: string }) {
  return `${item.pin}: ${item.name}, ${item.price}`;
}
