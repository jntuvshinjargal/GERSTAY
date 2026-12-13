"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";

export function MapPlaceholder() {
  return <div className="h-full animate-pulse rounded-2xl border border-border bg-surface-muted" />;
}

/**
 * Renders `Component` only once its box comes within `margin` of the viewport.
 * MapLibre is the largest script on the site (~275 KB), so a map below the
 * fold, or in a pane hidden with display:none (the search map in list view on
 * phones), costs nothing until someone is about to see it.
 */
export function deferUntilVisible<P extends object>(Component: ComponentType<P>, margin = "300px") {
  function Deferred(props: P) {
    const ref = useRef<HTMLDivElement>(null);
    const [near, setNear] = useState(false);
    useEffect(() => {
      const el = ref.current;
      if (!el || near) return;
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setNear(true);
            io.disconnect();
          }
        },
        { rootMargin: margin },
      );
      io.observe(el);
      return () => io.disconnect();
    }, [near]);
    if (near) return <Component {...props} />;
    return (
      <div ref={ref} className="h-full">
        <MapPlaceholder />
      </div>
    );
  }
  Deferred.displayName = `DeferUntilVisible(${Component.displayName || Component.name || "Component"})`;
  return Deferred;
}
