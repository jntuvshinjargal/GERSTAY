"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Links result cards and map pins: hovering or focusing one highlights the
// other. Both sides talk through a window event, so neither needs to know
// how the other is rendered.

export const HOVER_EVENT = "gerstay:hover-stay";
export type HoverDetail = { id: string | null; from: "list" | "map" };

export const emitHover = (detail: HoverDetail) =>
  window.dispatchEvent(new CustomEvent<HoverDetail>(HOVER_EVENT, { detail }));

export function HoverCard({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const onHover = (e: Event) => {
      const { id: active, from } = (e as CustomEvent<HoverDetail>).detail;
      if (from !== "map") return;
      if (active === id) ref.current?.setAttribute("data-active", "");
      else ref.current?.removeAttribute("data-active");
    };
    window.addEventListener(HOVER_EVENT, onHover);
    return () => window.removeEventListener(HOVER_EVENT, onHover);
  }, [id]);

  const enter = () => emitHover({ id, from: "list" });
  const leave = () => emitHover({ id: null, from: "list" });

  return (
    <li
      ref={ref}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocus={enter}
      onBlur={leave}
      className="rounded-2xl transition-shadow data-[active]:ring-2 data-[active]:ring-primary"
    >
      {children}
    </li>
  );
}
