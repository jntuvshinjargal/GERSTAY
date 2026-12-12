"use client";

import { ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Photo = { id: string; url: string; alt: string };

/** Photo grid (one large, up to four small) with a full-screen viewer. */
export function StayGallery({
  photos,
  labels,
}: {
  photos: Photo[];
  labels: { showAll: string; close: string; prev: string; next: string; counter: string[] };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);

  const open = (i: number) => {
    setIndex(i);
    dialog.current?.showModal();
  };
  const step = (d: number) => setIndex((i) => (i + d + photos.length) % photos.length);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setIndex((i) => (i + 1) % photos.length);
      if (e.key === "ArrowLeft") setIndex((i) => (i - 1 + photos.length) % photos.length);
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [photos.length]);

  const shown = photos.slice(0, 5);
  const current = photos[index];

  return (
    <>
      <div
        className={cn(
          "relative grid h-64 gap-2 overflow-hidden rounded-2xl sm:h-96",
          shown.length > 1 && "sm:grid-cols-4 sm:grid-rows-2",
        )}
      >
        {shown.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => open(i)}
            className={cn(
              "group relative overflow-hidden bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white",
              i === 0 ? "sm:col-span-2 sm:row-span-2" : "hidden sm:block",
              i === 0 && shown.length === 2 && "sm:col-span-3",
              shown.length === 2 && i === 1 && "sm:row-span-2",
            )}
          >
            <Image
              src={p.url}
              alt={p.alt}
              fill
              priority={i === 0}
              sizes={i === 0 ? "(min-width: 1024px) 640px, 100vw" : "320px"}
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </button>
        ))}
        {photos.length > 1 && (
          <button
            type="button"
            onClick={() => open(0)}
            className="absolute bottom-3 right-3 inline-flex items-center gap-2 rounded-full bg-surface/95 px-3.5 py-2 text-sm font-medium text-foreground shadow-soft hover:bg-surface"
          >
            <Images aria-hidden className="size-4" />
            {labels.showAll}
          </button>
        )}
      </div>

      <dialog
        ref={dialog}
        aria-label={labels.showAll}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto h-dvh max-h-none w-screen max-w-none bg-black/95 p-0 text-white backdrop:bg-black/80"
      >
        {current && (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm text-white/80" aria-live="polite">
                {labels.counter[index]}
              </span>
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                aria-label={labels.close}
                className="inline-flex size-10 items-center justify-center rounded-full hover:bg-white/10"
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>
            <div className="relative flex-1">
              <Image key={current.id} src={current.url} alt={current.alt} fill sizes="100vw" className="object-contain" />
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    aria-label={labels.prev}
                    className="absolute left-3 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
                  >
                    <ChevronLeft aria-hidden className="size-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    aria-label={labels.next}
                    className="absolute right-3 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
                  >
                    <ChevronRight aria-hidden className="size-6" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
