"use client";

import { LoaderCircle, LocateFixed } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Asks for the browser's location (only after a click, or when the guest came
 * from a "Show what's near me" link) and opens /explore around it. The
 * position is rounded to ~1 km before it goes into the URL.
 */
export function LocateButton({
  labels,
  radius,
  auto = false,
  variant = "solid",
}: {
  labels: { locate: string; locating: string; denied: string; unsupported: string; failed: string };
  radius?: number;
  auto?: boolean;
  variant?: "solid" | "outline";
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "denied" | "unsupported" | "failed">("idle");
  const asked = useRef(false);

  function locate() {
    if (!("geolocation" in navigator)) return setState("unsupported");
    setState("busy");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const query: Record<string, string> = { near: `${coords.latitude.toFixed(2)},${coords.longitude.toFixed(2)}` };
        if (radius) query.radius = String(radius);
        router.push({ pathname: "/explore", query });
        setState("idle");
      },
      (err) => setState(err.code === err.PERMISSION_DENIED ? "denied" : "failed"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  }

  useEffect(() => {
    if (auto && !asked.current) {
      asked.current = true;
      const id = setTimeout(locate, 0);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, [auto]);

  const message = state === "denied" ? labels.denied : state === "unsupported" ? labels.unsupported : state === "failed" ? labels.failed : null;

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={locate}
        disabled={state === "busy"}
        className={cn(
          "inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors disabled:opacity-70",
          variant === "solid"
            ? "bg-accent text-accent-foreground shadow-soft hover:brightness-105"
            : "border border-border bg-surface text-foreground hover:bg-surface-muted",
        )}
      >
        {state === "busy" ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <LocateFixed aria-hidden className="size-4" />}
        {state === "busy" ? labels.locating : labels.locate}
      </button>
      {message && (
        <p role="alert" className={cn("max-w-sm text-sm", variant === "solid" ? "text-white/90" : "text-muted")}>
          {message}
        </p>
      )}
    </div>
  );
}
