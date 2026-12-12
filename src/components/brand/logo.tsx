import { cn } from "@/lib/utils";

/** Ger (yurt) mark: a dome with the toono (crown ring) and a door. */
export function GerMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8", className)}>
      <defs>
        <linearGradient id="gs-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--primary)" />
          <stop offset="0.6" stopColor="var(--secondary)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#gs-mark)" />
      <path d="M6.5 22.5V18c0-1 .6-1.9 1.5-2.3L16 11.5l8 4.2c.9.4 1.5 1.3 1.5 2.3v4.5z" fill="#fff" />
      <path d="M13.5 12.8 16 9.5l2.5 3.3" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="14.2" y="17.6" width="3.6" height="4.9" rx="0.8" fill="var(--primary-strong)" />
      <path d="M6.5 18.2h19" stroke="var(--primary-strong)" strokeOpacity=".25" strokeWidth="1" />
    </svg>
  );
}

export function Logo({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <GerMark />
      <span
        className={cn(
          "text-lg font-extrabold tracking-[0.14em]",
          inverted ? "text-white" : "text-foreground",
        )}
      >
        GER<span className={inverted ? "text-white/70" : "text-primary"}>STAY</span>
      </span>
    </span>
  );
}
