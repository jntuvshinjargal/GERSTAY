"use client";

import { List, LocateFixed, LoaderCircle, Map as MapIcon, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useSearch } from "./search-shell";

/** Asks for the browser's location, then sorts results by distance from it. */
export function NearMeButton({ label, busyLabel, deniedLabel }: { label: string; busyLabel: string; deniedLabel: string }) {
  const { query, navigate } = useSearch();
  const [state, setState] = useState<"idle" | "busy" | "denied">("idle");

  function locate() {
    if (!("geolocation" in navigator)) return setState("denied");
    setState("busy");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setState("idle");
        const next = { ...query, near: `${coords.latitude.toFixed(4)},${coords.longitude.toFixed(4)}`, sort: "distance" };
        navigate(next);
      },
      () => setState("denied"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={locate}
        disabled={state === "busy"}
        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-sm font-medium hover:bg-surface-muted disabled:opacity-60"
      >
        {state === "busy" ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <LocateFixed aria-hidden className="size-4" />}
        {state === "busy" ? busyLabel : label}
      </button>
      {state === "denied" && (
        <span role="status" className="text-xs text-muted">
          {deniedLabel}
        </span>
      )}
    </span>
  );
}

/** Floating list/map switch below the xl breakpoint. */
export function ViewToggle({ listLabel, mapLabel }: { listLabel: string; mapLabel: string }) {
  const { view, setView } = useSearch();
  const toMap = view === "list";
  return (
    <button
      type="button"
      onClick={() => {
        setView(toMap ? "map" : "list");
        window.scrollTo({ top: 0 });
      }}
      className="fixed bottom-5 left-1/2 z-30 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background shadow-lift xl:hidden"
    >
      {toMap ? <MapIcon aria-hidden className="size-4" /> : <List aria-hidden className="size-4" />}
      {toMap ? mapLabel : listLabel}
    </button>
  );
}

export function FiltersButton({ label }: { label: string }) {
  const { setFiltersOpen } = useSearch();
  return (
    <button
      type="button"
      onClick={() => setFiltersOpen(true)}
      className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-sm font-medium hover:bg-surface-muted lg:hidden"
    >
      <SlidersHorizontal aria-hidden className="size-4" />
      {label}
    </button>
  );
}

/**
 * The filter panel: a sidebar from lg up, a full-screen sheet below it.
 * Filters apply as they change in both, so the sheet only needs a close button.
 */
export function FilterPanel({
  title,
  closeLabel,
  doneLabel,
  children,
}: {
  title: string;
  closeLabel: string;
  doneLabel: string;
  children: ReactNode;
}) {
  const { filtersOpen, setFiltersOpen } = useSearch();

  useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFiltersOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [filtersOpen, setFiltersOpen]);

  return (
    <aside
      aria-label={title}
      className={cn(
        "lg:static lg:block lg:bg-transparent lg:p-0",
        filtersOpen ? "fixed inset-0 z-50 flex flex-col bg-background" : "hidden",
      )}
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3 lg:hidden">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button
          type="button"
          onClick={() => setFiltersOpen(false)}
          aria-label={closeLabel}
          className="inline-flex size-10 items-center justify-center rounded-full hover:bg-surface-muted"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 lg:overflow-visible lg:p-0">{children}</div>
      <div className="border-t border-border p-4 lg:hidden">
        <button
          type="button"
          onClick={() => setFiltersOpen(false)}
          className="h-11 w-full rounded-full bg-primary text-sm font-semibold text-primary-foreground"
        >
          {doneLabel}
        </button>
      </div>
    </aside>
  );
}
