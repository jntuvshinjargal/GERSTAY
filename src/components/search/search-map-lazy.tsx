"use client";

import dynamic from "next/dynamic";

/** MapLibre needs the browser (WebGL), and is heavy: load it on the client only. */
export const SearchMapLazy = dynamic(() => import("./search-map"), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-2xl border border-border bg-surface-muted" />,
});
