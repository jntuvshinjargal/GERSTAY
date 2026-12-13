"use client";

import dynamic from "next/dynamic";
import { deferUntilVisible, MapPlaceholder } from "@/components/map/defer-until-visible";

/** MapLibre needs the browser (WebGL) and is heavy: client only, loaded when the map is about to be seen. */
export const ExploreMapLazy = deferUntilVisible(
  dynamic(() => import("./explore-map"), { ssr: false, loading: () => <MapPlaceholder /> }),
);
