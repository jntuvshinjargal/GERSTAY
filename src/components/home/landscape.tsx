/**
 * Twilight lake scene for the hero: sun, two mountain ridges, a ger camp on
 * the shore and the lake with reflections. Colours come from theme tokens.
 */
export function Landscape({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1440 560"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden
      className={className}
    >
      <defs>
        <radialGradient id="ls-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fff1d6" />
          <stop offset="0.55" stopColor="#ffc89a" />
          <stop offset="1" stopColor="var(--hero-4)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ls-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--hero-3)" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="var(--hero-2)" stopOpacity="0.9" />
          <stop offset="1" stopColor="var(--hero-1)" />
        </linearGradient>
        <linearGradient id="ls-glow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd2a6" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ffd2a6" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* sun */}
      <circle cx="1040" cy="330" r="190" fill="url(#ls-sun)" opacity="0.55" />
      <circle cx="1040" cy="330" r="62" fill="#ffe2bd" opacity="0.95" />

      {/* far ridge */}
      <path
        d="M0 352 L95 318 L170 334 L280 262 L380 316 L470 288 L560 322 L690 246 L800 312 L905 286 L1010 330 L1120 268 L1230 318 L1330 284 L1440 312 V430 H0Z"
        fill="var(--hero-3)"
        opacity="0.55"
      />
      {/* near ridge */}
      <path
        d="M0 398 L80 372 L170 388 L265 346 L360 384 L455 360 L560 394 L660 352 L770 392 L880 368 L980 396 L1090 360 L1200 394 L1320 370 L1440 392 V440 H0Z"
        fill="var(--hero-1)"
        opacity="0.72"
      />
      {/* shore */}
      <path d="M0 430 C240 418 480 424 720 428 C960 432 1200 422 1440 428 V444 H0Z" fill="var(--hero-1)" opacity="0.9" />

      {/* ger camp */}
      <g fill="#f7f1e8" opacity="0.92">
        {[
          [210, 1],
          [262, 0.82],
          [304, 0.68],
        ].map(([x, s]) => (
          <g key={x} transform={`translate(${x} 430) scale(${s})`}>
            <path d="M-22 0 V-12 C-22 -14 -21 -15 -19 -16 L0 -26 L19 -16 C21 -15 22 -14 22 -12 V0Z" />
            <rect x="-4" y="-10" width="8" height="10" rx="1" fill="var(--hero-4)" opacity="0.9" />
          </g>
        ))}
        <path d="M262 400 v-6" stroke="#f7f1e8" strokeWidth="1.5" opacity="0.5" />
      </g>

      {/* lake */}
      <rect x="0" y="440" width="1440" height="120" fill="url(#ls-water)" />
      <path d="M1000 440 h80 l40 120 h-160z" fill="url(#ls-glow)" opacity="0.5" />
      <g stroke="#ffffff" strokeLinecap="round" opacity="0.22">
        <path d="M120 470 h140 M420 488 h90 M700 466 h120 M980 480 h160 M1240 500 h110 M300 520 h80 M860 530 h70" strokeWidth="2" />
        <path d="M1010 462 h60 M1000 476 h80 M1020 494 h40 M1012 512 h56" strokeWidth="3" stroke="#ffe2bd" opacity="0.9" />
      </g>
    </svg>
  );
}
