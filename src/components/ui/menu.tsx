"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type MenuItem = {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  selected?: boolean;
  onSelect: () => void;
};

/**
 * Small accessible single-select menu (button + menuitemradio list).
 * Closes on outside click, Escape, Tab or selection; arrow keys move focus.
 */
export function Menu({
  label,
  trigger,
  items,
  align = "end",
  triggerClassName,
}: {
  label: string;
  trigger: ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    const selected =
      listRef.current?.querySelector<HTMLElement>('[aria-checked="true"]') ??
      listRef.current?.querySelector<HTMLElement>('[role="menuitemradio"]');
    selected?.focus();
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const focusItem = (delta: number) => {
    const nodes = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [],
    );
    const i = nodes.indexOf(document.activeElement as HTMLElement);
    nodes[(i + delta + nodes.length) % nodes.length]?.focus();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          "inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors hover:bg-surface-muted",
          triggerClassName,
        )}
      >
        {/* The label goes in the content, not aria-label, so the spoken name
            includes any visible text (e.g. "Language EN"; WCAG 2.5.3). */}
        <span className="sr-only">{label} </span>
        {trigger}
      </button>
      {open && (
        <div
          ref={listRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setOpen(false);
              buttonRef.current?.focus();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              focusItem(1);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              focusItem(-1);
            } else if (e.key === "Tab") {
              setOpen(false);
            }
          }}
          className={cn(
            "absolute top-full z-50 mt-2 min-w-44 overflow-hidden rounded-xl border border-border bg-surface p-1.5 text-foreground shadow-lift",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitemradio"
              aria-checked={!!item.selected}
              tabIndex={-1}
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
                item.onSelect();
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm outline-none transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none",
                item.selected && "font-semibold text-primary",
              )}
            >
              {item.icon && <span className="text-muted [&_svg]:size-4">{item.icon}</span>}
              <span className="flex-1">{item.label}</span>
              {item.selected && <Check aria-hidden className="size-4" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
