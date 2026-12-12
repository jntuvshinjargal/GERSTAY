"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { Field, FormAlert, Input } from "@/components/ui/field";
import { calendarActions, LIMITS, type ActionResult, type CalendarAction } from "@/lib/listing/schemas";
import { inSeason, monthOf } from "@/lib/listing/season";
import { cn } from "@/lib/utils";
import { updateCalendar } from "@/server/actions/listings";
import type { CalendarDay } from "@/server/queries/listings";
import { useFieldErrorText } from "./form-bits";

type Room = { id: string; basePriceMnt: number; totalUnits: number; basePriceLabel: string };

/** A night plus its labels, formatted on the server so hydration is exact. */
export type CalendarCell = CalendarDay & { label: string; priceLabel: string; compactPrice: string };
type Season = { start: number | null; end: number | null };

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Month grid for one room type. Click a first and a last night (or type any
 * range in the panel) and apply a change to every night in between.
 */
export function AvailabilityCalendar({
  propertyId,
  room,
  days,
  today,
  season,
  weekdays,
}: {
  propertyId: string;
  room: Room;
  days: CalendarCell[];
  today: string;
  season: Season;
  /** Monday…Sunday, short. */
  weekdays: string[];
}) {
  const t = useTranslations("Listing.calendar");
  const te = useTranslations("Listing.errors");
  const err = useFieldErrorText();
  const gridRef = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [action, setAction] = useState<CalendarAction>("setPrice");
  const [result, setResult] = useState<ActionResult<{ nights: number }> | null>(null);
  const [pending, startTransition] = useTransition();

  // Monday-first weeks (as in Mongolia and China).
  const leading = (utc(days[0]!.date).getUTCDay() + 6) % 7;

  const pick = (date: string, extend: boolean) => {
    setResult(null);
    if (extend && (anchor || range)) {
      const start = anchor ?? range!.from;
      setRange(date < start ? { from: date, to: start } : { from: start, to: date });
      setAnchor(null);
    } else if (anchor) {
      setRange(date < anchor ? { from: date, to: anchor } : { from: anchor, to: date });
      setAnchor(null);
    } else {
      setRange({ from: date, to: date });
      setAnchor(date);
    }
  };

  const onGridKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    const current = (event.target as HTMLElement).dataset.date;
    if (!step || !current) return;
    event.preventDefault();
    const next = new Date(utc(current).getTime() + step * 86_400_000);
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${iso(next)}"]`)?.focus();
  };

  const nights = range ? Math.round((utc(range.to).getTime() - utc(range.from).getTime()) / 86_400_000) + 1 : 0;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const res = await updateCalendar(propertyId, room.id, null, formData);
      setResult(res);
      if (res.ok) {
        setRange(null);
        setAnchor(null);
      }
    });
  };
  const fieldError = (name: string) => (result && !result.ok ? result.fieldErrors?.[name] : undefined);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div>
        <div ref={gridRef} onKeyDown={onGridKey} className="select-none">
          <div aria-hidden className="grid grid-cols-7 gap-1.5 pb-1.5">
            {weekdays.map((d) => (
              <div key={d} className="text-center text-xs font-medium uppercase tracking-wide text-muted">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: leading }, (_, i) => (
              <div key={`pad-${i}`} aria-hidden />
            ))}
            {days.map((day) => {
              const past = day.date < today;
              const open = inSeason(monthOf(day.date), season.start, season.end);
              const total = day.unitsTotal ?? room.totalUnits;
              const free = Math.max(0, total - day.unitsHeld - day.unitsBooked);
              const custom = day.priceMnt != null;
              const selected = !!range && day.date >= range.from && day.date <= range.to;
              const status = !open ? t("offSeason") : day.isClosed ? t("closed") : free === 0 ? t("soldOut") : t("free", { free, total });
              return (
                <button
                  key={day.date}
                  type="button"
                  data-date={day.date}
                  disabled={past}
                  aria-pressed={selected}
                  aria-label={`${day.label}: ${t("dayStatus", { price: day.priceLabel, status })}`}
                  onClick={(e) => pick(day.date, e.shiftKey)}
                  className={cn(
                    "relative flex min-h-16 flex-col items-start rounded-xl border p-1.5 text-left transition-colors sm:min-h-20 sm:p-2",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                    past && "cursor-not-allowed opacity-40",
                    !open && "bg-stripes border-dashed",
                    day.isClosed && open && "border-border bg-surface-muted",
                    !day.isClosed && open && "border-border bg-surface hover:border-primary/50",
                    selected && "border-primary bg-primary/12 ring-1 ring-primary",
                    day.date === today && "outline outline-2 outline-offset-1 outline-accent",
                  )}
                >
                  <span className="text-xs font-semibold tabular-nums sm:text-sm">{Number(day.date.slice(8))}</span>
                  <span
                    className={cn(
                      "mt-auto block w-full truncate text-[11px] font-medium tabular-nums sm:text-xs",
                      custom ? "text-accent" : "text-foreground/80",
                      (day.isClosed || !open) && "line-through opacity-60",
                    )}
                  >
                    {day.compactPrice}
                  </span>
                  <span className="block w-full truncate text-[10px] text-muted sm:text-[11px]">
                    {!open ? t("offSeason") : day.isClosed ? t("closed") : free === 0 ? t("soldOut") : `${free}/${total}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <ul aria-label={t("legend")} className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-3 rounded border border-border bg-surface" />
            {t("legendOpen")}
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-3 rounded border border-border bg-surface-muted" />
            {t("legendClosed")}
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="bg-stripes size-3 rounded border border-dashed border-border" />
            {t("legendOffSeason")}
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-3 rounded bg-accent" />
            {t("legendCustom")}
          </li>
        </ul>
      </div>

      <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-2xl border border-border bg-surface-muted/40 p-4 lg:sticky lg:top-24">
        <p className="text-sm text-muted" aria-live="polite">
          {range ? <span className="font-semibold text-foreground">{t("selected", { count: nights })}</span> : t("selectHint")}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("from")} htmlFor="cal-from" error={err(fieldError("from"))}>
            <Input
              id="cal-from"
              name="from"
              type="date"
              min={today}
              required
              value={range?.from ?? ""}
              onChange={(e) => setRange((r) => ({ from: e.target.value, to: r?.to && r.to >= e.target.value ? r.to : e.target.value }))}
              aria-invalid={!!fieldError("from")}
              className="px-2.5"
            />
          </Field>
          <Field label={t("to")} htmlFor="cal-to" error={err(fieldError("to"))}>
            <Input
              id="cal-to"
              name="to"
              type="date"
              min={range?.from ?? today}
              required
              value={range?.to ?? ""}
              onChange={(e) => setRange((r) => ({ from: r?.from ?? e.target.value, to: e.target.value }))}
              aria-invalid={!!fieldError("to")}
              className="px-2.5"
            />
          </Field>
        </div>

        <fieldset>
          <legend className="text-sm font-medium">{t("action")}</legend>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {calendarActions.map((a) => (
              <label
                key={a}
                className="flex cursor-pointer items-center justify-center rounded-lg border border-border bg-surface px-2 py-2 text-center text-xs font-medium transition-colors hover:border-primary/40 has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40"
              >
                <input
                  type="radio"
                  name="action"
                  value={a}
                  checked={action === a}
                  onChange={() => setAction(a)}
                  className="sr-only"
                />
                {t(a)}
              </label>
            ))}
          </div>
        </fieldset>

        {action === "setPrice" && (
          <Field label={t("price")} htmlFor="cal-price" error={err(fieldError("priceMnt"))}>
            <Input
              id="cal-price"
              name="priceMnt"
              type="number"
              inputMode="numeric"
              min={0}
              max={LIMITS.maxPriceMnt}
              defaultValue={room.basePriceMnt}
              aria-invalid={!!fieldError("priceMnt")}
            />
          </Field>
        )}
        {action === "setUnits" && (
          <Field label={t("units", { max: room.totalUnits })} htmlFor="cal-units" error={err(fieldError("units"))}>
            <Input
              id="cal-units"
              name="units"
              type="number"
              inputMode="numeric"
              min={0}
              max={room.totalUnits}
              defaultValue={room.totalUnits}
              aria-invalid={!!fieldError("units")}
            />
          </Field>
        )}

        {result && !result.ok && !result.fieldErrors && <FormAlert>{te(result.error as "server")}</FormAlert>}
        {result?.ok && (
          <p role="status" className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-300">
            <Check aria-hidden className="size-4" />
            {t("saved", { count: result.data.nights })}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={pending || !range}
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-soft transition-colors hover:bg-primary-strong disabled:opacity-50"
          >
            {pending && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
            {t("apply")}
          </button>
          {range && (
            <button
              type="button"
              onClick={() => {
                setRange(null);
                setAnchor(null);
              }}
              className="h-10 rounded-full px-4 text-sm font-medium text-muted hover:bg-surface-muted hover:text-foreground"
            >
              {t("clearSelection")}
            </button>
          )}
        </div>
        <p className="text-xs text-muted">{t("basePrice", { price: room.basePriceLabel })}</p>
      </form>
    </div>
  );
}
