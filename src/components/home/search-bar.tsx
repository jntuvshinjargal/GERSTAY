"use client";

import { CalendarDays, LocateFixed, MapPin, Minus, Plus, Search, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const todayIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

export function SearchBar() {
  const t = useTranslations("Search");
  const router = useRouter();
  const [where, setWhere] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState(2);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const query: Record<string, string> = { guests: String(guests) };
    if (where.trim()) query.q = where.trim();
    if (checkIn) query.checkIn = checkIn;
    if (checkOut) query.checkOut = checkOut;
    router.push({ pathname: "/search", query });
  }

  const field =
    "group flex min-w-0 flex-1 flex-col justify-center rounded-xl px-4 py-2.5 transition-colors focus-within:bg-surface-muted hover:bg-surface-muted";
  const label = "flex items-center gap-1.5 text-xs font-semibold text-foreground";
  const input =
    "w-full min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted focus:outline-none [color-scheme:inherit]";

  return (
    <div className="w-full max-w-4xl">
      <form
        role="search"
        aria-label={t("label")}
        onSubmit={onSubmit}
        className="flex flex-col gap-1 rounded-2xl border border-white/30 bg-surface/95 p-2 text-foreground shadow-lift backdrop-blur-xl md:flex-row md:items-stretch md:rounded-full md:pl-3"
      >
        <label className={cn(field, "md:flex-[1.5] md:rounded-full")}>
          <span className={label}>
            <MapPin aria-hidden className="size-3.5 text-primary" />
            {t("where")}
          </span>
          <input
            name="q"
            value={where}
            onChange={(e) => setWhere(e.target.value)}
            placeholder={t("wherePlaceholder")}
            className={input}
            autoComplete="off"
          />
        </label>

        <div className="hidden w-px self-stretch bg-border md:my-3 md:block" />

        <div className="grid grid-cols-2 gap-1 md:contents">
          <label className={cn(field, "md:rounded-full")}>
            <span className={label}>
              <CalendarDays aria-hidden className="size-3.5 text-primary" />
              {t("checkIn")}
            </span>
            <input
              type="date"
              name="checkIn"
              value={checkIn}
              onFocus={(e) => (e.currentTarget.min = todayIso())}
              onChange={(e) => {
                setCheckIn(e.target.value);
                if (checkOut && checkOut <= e.target.value) setCheckOut("");
              }}
              className={input}
            />
          </label>
          <div className="hidden w-px self-stretch bg-border md:my-3 md:block" />
          <label className={cn(field, "md:rounded-full")}>
            <span className={label}>
              <CalendarDays aria-hidden className="size-3.5 text-primary" />
              {t("checkOut")}
            </span>
            <input
              type="date"
              name="checkOut"
              value={checkOut}
              min={checkIn || undefined}
              onFocus={(e) => !checkIn && (e.currentTarget.min = todayIso())}
              onChange={(e) => setCheckOut(e.target.value)}
              className={input}
            />
          </label>
        </div>

        <div className="hidden w-px self-stretch bg-border md:my-3 md:block" />

        <div className={cn(field, "flex-row items-center justify-between gap-3 md:flex-none md:rounded-full")}>
          <div>
            <span className={label} id="guests-label">
              <Users aria-hidden className="size-3.5 text-primary" />
              {t("guests")}
            </span>
            <output aria-labelledby="guests-label" aria-live="polite" className="block whitespace-nowrap text-sm">
              {t("guestCount", { count: guests })}
            </output>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={t("decrease")}
              disabled={guests <= 1}
              onClick={() => setGuests((g) => Math.max(1, g - 1))}
              className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-surface hover:border-primary disabled:opacity-40"
            >
              <Minus className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={t("increase")}
              disabled={guests >= 16}
              onClick={() => setGuests((g) => Math.min(16, g + 1))}
              className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-surface hover:border-primary disabled:opacity-40"
            >
              <Plus className="size-3.5" />
            </button>
          </div>
        </div>

        <Button type="submit" variant="accent" size="lg" className="m-0.5 md:h-auto md:px-7">
          <Search aria-hidden />
          {t("submit")}
        </Button>
      </form>

      <Link href={{ pathname: "/explore", query: { locate: "1" } }} className={cn(buttonVariants({ variant: "glass", size: "sm" }), "mt-4")}>
        <LocateFixed aria-hidden />
        {t("nearMe")}
      </Link>
    </div>
  );
}
