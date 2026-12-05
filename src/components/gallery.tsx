"use client";

import { ChevronLeft, ChevronRight, Grid2x2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

export function Gallery({ images, title }: { images: string[]; title: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const step = useCallback((d: number) => setOpen((i) => (i === null ? i : (i + d + images.length) % images.length)), [images.length]);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, close, step]);

  const thumbs = images.slice(1, 5);
  return (
    <>
      <div className="relative grid h-[280px] gap-2 overflow-hidden rounded-xl sm:h-[440px] sm:grid-cols-4 sm:grid-rows-2">
        <button className="group relative overflow-hidden sm:col-span-2 sm:row-span-2" onClick={() => setOpen(0)} aria-label="Open photo 1">
          <img src={images[0]} alt={title} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]" />
        </button>
        {thumbs.map((src, i) => (
          <button key={src + i} className="group relative hidden overflow-hidden sm:block" onClick={() => setOpen(i + 1)} aria-label={`Open photo ${i + 2}`}>
            <img src={src.replace("w=1400", "w=700")} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]" />
          </button>
        ))}
        <button
          onClick={() => setOpen(0)}
          className="absolute bottom-4 right-4 inline-flex items-center gap-2 rounded-xl border border-ink-900/10 bg-white px-3.5 py-2 text-sm font-semibold text-ink-900 shadow-sm hover:bg-ink-50"
        >
          <Grid2x2 className="h-4 w-4" /> Show all {images.length} photos
        </button>
      </div>

      {open !== null && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-ink-950/95" role="dialog" aria-modal aria-label="Photo viewer">
          <div className="flex items-center justify-between p-4 text-white">
            <span className="text-sm font-medium text-white/70">
              {open + 1} / {images.length}
            </span>
            <button onClick={close} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="relative flex flex-1 items-center justify-center px-4 pb-6 sm:px-20">
            <img src={images[open]} alt={`${title}, photo ${open + 1}`} className="max-h-full max-w-full rounded-xl object-contain" />
            {images.length > 1 && (
              <>
                <button onClick={() => step(-1)} className="absolute left-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 sm:left-6" aria-label="Previous photo">
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button onClick={() => step(1)} className="absolute right-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 sm:right-6" aria-label="Next photo">
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
