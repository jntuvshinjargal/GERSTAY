"use client";

import { BedDouble, CalendarDays, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { EmptyState } from "@/components/dashboard/ui";
import { Badge } from "@/components/dashboard/ui";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FormAlert, Input } from "@/components/ui/field";
import { Link } from "@/i18n/navigation";
import { htmlLang, localeLabels } from "@/i18n/routing";
import { bedTypes, contentLocales, LIMITS, type ActionResult } from "@/lib/listing/schemas";
import { deleteRoom, saveRoom } from "@/server/actions/listings";
import type { ListingRoom } from "@/server/queries/listings";
import { FormFooter, useFieldErrorText } from "./form-bits";

/** A room with its price already formatted on the server (see queries/format.ts). */
export type RoomWithLabel = ListingRoom & { priceLabel: string };

export function RoomManager({ propertyId, rooms }: { propertyId: string; rooms: RoomWithLabel[] }) {
  const t = useTranslations("Listing.rooms");
  const te = useTranslations("Listing.errors");
  const [editing, setEditing] = useState<string | "new" | null>(rooms.length ? null : "new");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const remove = (room: RoomWithLabel) => {
    if (!window.confirm(t("deleteConfirm"))) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteRoom(propertyId, room.id);
      if (!result.ok) setError(result.error);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">{t("subtitle")}</p>
        {editing !== "new" && (
          <Button size="sm" variant="accent" onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            {t("add")}
          </Button>
        )}
      </div>
      {error && <FormAlert>{te(error as "server")}</FormAlert>}

      {editing === "new" && (
        <div className="rounded-2xl border border-primary/40 bg-primary/5 p-5">
          <h2 className="mb-4 font-semibold">{t("add")}</h2>
          <RoomForm propertyId={propertyId} onDone={() => setEditing(null)} onCancel={rooms.length ? () => setEditing(null) : undefined} />
        </div>
      )}

      {rooms.length === 0 && editing !== "new" && (
        <EmptyState icon={BedDouble} title={t("empty")} body={t("emptyBody")} />
      )}

      <ul className="space-y-3">
        {rooms.map((room) => (
          <li key={room.id} className="rounded-2xl border border-border bg-surface p-5">
            {editing === room.id ? (
              <>
                <h2 className="mb-4 font-semibold">{room.name}</h2>
                <RoomForm propertyId={propertyId} room={room} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />
              </>
            ) : (
              <div className="flex flex-wrap items-start gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{room.name}</h2>
                    <Badge tone={room.isActive ? "success" : "muted"}>{room.isActive ? t("active") : t("inactive")}</Badge>
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                    <Users aria-hidden className="size-4" />
                    {t("summary", { guests: room.maxGuests, units: room.totalUnits, nights: room.minNights })}
                  </p>
                  {room.bedConfig.length > 0 && (
                    <p className="mt-0.5 text-sm text-muted">
                      {room.bedConfig.map((b) => `${b.count} × ${t(`bed.${b.type}`)}`).join(" · ")}
                    </p>
                  )}
                </div>
                <p className="text-lg font-bold tabular-nums">{t("perNight", { price: room.priceLabel })}</p>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  <Button size="sm" variant="outline" onClick={() => setEditing(room.id)} disabled={pending}>
                    <Pencil aria-hidden />
                    {t("edit")}
                  </Button>
                  <Link
                    href={`/owner/properties/${propertyId}/calendar?room=${room.id}`}
                    className={buttonVariants({ size: "sm", variant: "ghost" })}
                  >
                    <CalendarDays aria-hidden />
                    {t("openCalendar")}
                  </Link>
                  {!room.hasBookings && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => remove(room)}
                      disabled={pending}
                      aria-label={`${t("delete")}: ${room.name}`}
                      className="text-red-700 hover:bg-red-500/10 dark:text-red-300"
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function RoomForm({
  propertyId,
  room,
  onDone,
  onCancel,
}: {
  propertyId: string;
  room?: ListingRoom;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const t = useTranslations("Listing.rooms");
  const err = useFieldErrorText();
  const [state, setState] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const prefix = room?.id ?? "new";
  const fieldError = (name: string) => (state && !state.ok ? state.fieldErrors?.[name] : undefined);
  const beds = Object.fromEntries((room?.bedConfig ?? []).map((b) => [b.type, b.count]));

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await saveRoom(propertyId, room?.id ?? null, null, formData);
      setState(result);
      if (result.ok) onDone();
    });
  };

  const num = (name: string, label: string, opts: { min: number; max: number; value?: number; hint?: string }) => (
    <Field label={label} htmlFor={`${prefix}-${name}`} hint={opts.hint} error={err(fieldError(name))}>
      <Input
        id={`${prefix}-${name}`}
        name={name}
        type="number"
        inputMode="numeric"
        min={opts.min}
        max={opts.max}
        defaultValue={opts.value}
        aria-invalid={!!fieldError(name)}
        aria-describedby={fieldError(name) ? `${prefix}-${name}-error` : opts.hint ? `${prefix}-${name}-hint` : undefined}
      />
    </Field>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <fieldset>
        <legend className="text-sm font-medium">{t("names")}</legend>
        <p className="mt-0.5 text-xs text-muted" id={`${prefix}-names-hint`}>
          {t("namesHint")}
        </p>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {contentLocales.map((l) => (
            <div key={l}>
              <label htmlFor={`${prefix}-name_${l}`} className="mb-1 block text-xs font-medium text-muted" lang={htmlLang[l]}>
                {localeLabels[l].native}
              </label>
              <Input
                id={`${prefix}-name_${l}`}
                name={`name_${l}`}
                lang={htmlLang[l]}
                maxLength={LIMITS.roomName}
                defaultValue={room?.names[l] ?? ""}
                aria-invalid={l === "en" && !!fieldError("name_en")}
                aria-describedby={`${prefix}-names-hint`}
              />
            </div>
          ))}
        </div>
        {fieldError("name_en") && (
          <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">{err(fieldError("name_en"))}</p>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {num("basePriceMnt", t("basePrice"), { min: 0, max: LIMITS.maxPriceMnt, value: room?.basePriceMnt })}
        {num("totalUnits", t("totalUnits"), { min: 1, max: LIMITS.totalUnits, value: room?.totalUnits ?? 1, hint: t("totalUnitsHint") })}
        {num("maxGuests", t("maxGuests"), { min: 1, max: LIMITS.maxGuests, value: room?.maxGuests ?? 2 })}
        {num("minNights", t("minNights"), { min: 1, max: LIMITS.minNights, value: room?.minNights ?? 1 })}
      </div>

      <fieldset>
        <legend className="text-sm font-medium">{t("beds")}</legend>
        <div className="mt-2 grid grid-cols-3 gap-3 sm:grid-cols-6">
          {bedTypes.map((type) => (
            <div key={type}>
              <label htmlFor={`${prefix}-beds_${type}`} className="mb-1 block text-xs font-medium text-muted">
                {t(`bed.${type}`)}
              </label>
              <Input
                id={`${prefix}-beds_${type}`}
                name={`beds_${type}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={LIMITS.bedsPerType}
                defaultValue={beds[type] ?? 0}
                aria-invalid={!!fieldError(`beds_${type}`)}
              />
            </div>
          ))}
        </div>
      </fieldset>

      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" name="isActive" defaultChecked={room?.isActive ?? true} className="mt-0.5 size-4 accent-[var(--color-primary)]" />
        <span>
          <span className="font-medium">{t("active")}</span>
          <span className="block text-xs text-muted">{t("activeHint")}</span>
        </span>
      </label>

      <FormFooter
        state={state}
        pending={pending}
        label={t("save")}
        extra={
          onCancel && (
            <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
              {t("cancel")}
            </Button>
          )
        }
      />
    </form>
  );
}
