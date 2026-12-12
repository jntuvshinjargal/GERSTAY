"use client";

import { ArrowLeft, ArrowRight, ImagePlus, LoaderCircle, Star, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type ComponentProps, type DragEvent, type ReactNode } from "react";
import { FormAlert } from "@/components/ui/field";
import { LIMITS, type ActionResult } from "@/lib/listing/schemas";
import { cn } from "@/lib/utils";
import { deletePhoto, movePhoto, setCoverPhoto } from "@/server/actions/listings";
import type { ListingPhoto } from "@/server/queries/listings";

type UploadError = { name: string; error: "tooLarge" | "notImage" | "limit" | "server" };

export function PhotoManager({ propertyId, photos, name }: { propertyId: string; photos: ListingPhoto[]; name: string }) {
  const t = useTranslations("Listing.photos");
  const te = useTranslations("Listing.errors");
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<{ added: number; errors: UploadError[] } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const full = photos.length >= LIMITS.photosPerListing;

  async function upload(files: File[]) {
    if (!files.length || uploading) return;
    setNotice(null);
    setUploading(files.length);
    const body = new FormData();
    for (const f of files) body.append("files", f);
    try {
      const res = await fetch(`/api/owner/properties/${propertyId}/photos`, { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { added?: number; errors?: UploadError[] };
      setNotice({
        added: json.added ?? 0,
        errors: json.errors ?? (res.ok ? [] : files.map((f) => ({ name: f.name, error: "server" as const }))),
      });
      router.refresh();
    } catch {
      setNotice({ added: 0, errors: files.map((f) => ({ name: f.name, error: "server" })) });
    } finally {
      setUploading(0);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const run = (photoId: string, fn: () => Promise<ActionResult>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setActionError(null);
    setBusyId(photoId);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) setActionError(result.error);
      setBusyId(null);
    });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!full) void upload([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/") || f.name.match(/\.(heic|heif|avif)$/i)));
  };

  return (
    <div className="space-y-5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!full) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors",
          dragging ? "border-primary bg-primary/8" : "border-border bg-surface-muted/50",
          full && "opacity-60",
        )}
      >
        {uploading ? (
          <p role="status" className="inline-flex items-center gap-2 text-sm font-medium">
            <LoaderCircle aria-hidden className="size-5 animate-spin text-primary" />
            {t("uploading", { count: uploading })}
          </p>
        ) : (
          <>
            <ImagePlus aria-hidden className="size-8 text-primary" />
            <p className="mt-3 text-sm font-medium">
              {t("drop")}{" "}
              <button
                type="button"
                disabled={full}
                onClick={() => inputRef.current?.click()}
                className="font-semibold text-primary underline-offset-2 hover:underline disabled:no-underline"
              >
                {t("browse")}
              </button>
            </p>
            <p className="mt-1.5 max-w-md text-xs text-muted">{t("rules", { max: LIMITS.photosPerListing })}</p>
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
          className="sr-only"
          tabIndex={-1}
          aria-label={t("browse")}
          onChange={(e) => void upload([...(e.target.files ?? [])])}
        />
      </div>

      <div aria-live="polite" className="space-y-2 empty:hidden">
        {notice && notice.added > 0 && <FormAlert tone="info">{t("uploaded", { count: notice.added })}</FormAlert>}
        {notice?.errors.map((e, i) => (
          <FormAlert key={i}>{t(`errors.${e.error}`, { name: e.name, max: LIMITS.photosPerListing })}</FormAlert>
        ))}
        {actionError && <FormAlert>{te(actionError as "server")}</FormAlert>}
      </div>

      {photos.length ? (
        <ol className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {photos.map((photo, i) => {
            const busy = pending && busyId === photo.id;
            return (
              <li key={photo.id} className="group overflow-hidden rounded-2xl border border-border bg-surface shadow-soft">
                <div className="relative aspect-[4/3] bg-surface-muted">
                  <Image
                    src={photo.url}
                    alt={t("photoAlt", { index: i + 1, name })}
                    fill
                    sizes="(min-width: 1024px) 25vw, 50vw"
                    className={cn("object-cover transition-opacity", busy && "opacity-50")}
                  />
                  {photo.isCover && (
                    <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground shadow-soft">
                      <Star aria-hidden className="size-3 fill-current" />
                      {t("cover")}
                    </span>
                  )}
                  {busy && <LoaderCircle aria-hidden className="absolute inset-0 m-auto size-6 animate-spin text-white" />}
                </div>
                <div className="flex items-center gap-1 p-2">
                  <IconButton
                    label={t("moveEarlier")}
                    disabled={pending || i === 0}
                    onClick={() => run(photo.id, () => movePhoto(propertyId, photo.id, -1))}
                  >
                    <ArrowLeft />
                  </IconButton>
                  <IconButton
                    label={t("moveLater")}
                    disabled={pending || i === photos.length - 1}
                    onClick={() => run(photo.id, () => movePhoto(propertyId, photo.id, 1))}
                  >
                    <ArrowRight />
                  </IconButton>
                  {!photo.isCover && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => run(photo.id, () => setCoverPhoto(propertyId, photo.id))}
                      className="ml-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
                    >
                      {t("makeCover")}
                    </button>
                  )}
                  <IconButton
                    label={t("delete")}
                    disabled={pending}
                    className="ml-auto text-red-700 hover:bg-red-500/10 dark:text-red-300"
                    onClick={() => run(photo.id, () => deletePhoto(propertyId, photo.id), t("deleteConfirm"))}
                  >
                    <Trash2 />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="py-6 text-center text-sm text-muted">{t("empty")}</p>
      )}
    </div>
  );
}

function IconButton({
  label,
  children,
  className,
  ...props
}: { label: string; children: ReactNode; className?: string } & Omit<ComponentProps<"button">, "children">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-4",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
