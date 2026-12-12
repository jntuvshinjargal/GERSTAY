"use client";

import dynamic from "next/dynamic";

export const StayMapLazy = dynamic(() => import("./stay-map"), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse rounded-2xl border border-border bg-surface-muted" />,
});
