"use client";

import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "./ui";

export function FavouriteButton({
  listingId,
  initial,
  variant = "overlay",
}: {
  listingId: string;
  initial: boolean;
  variant?: "overlay" | "button";
}) {
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    setSaved((s) => !s);
    const res = await fetch(`/api/listings/${listingId}/favourite`, { method: "POST" });
    setBusy(false);
    if (res.status === 401) {
      setSaved(initial);
      toast("Log in to save homes", { action: { label: "Log in", onClick: () => router.push(`/login?next=${location.pathname}`) } });
      return;
    }
    if (!res.ok) {
      setSaved((s) => !s);
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Could not update saved homes.");
      return;
    }
    const { saved: now } = await res.json();
    setSaved(now);
    toast.success(now ? "Saved to your shortlist" : "Removed from your shortlist");
  };

  if (variant === "button") {
    return (
      <button
        onClick={toggle}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
          saved ? "text-ink-900" : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
        )}
        aria-pressed={saved}
      >
        <Heart className={cn("h-4 w-4", saved && "fill-red-500 text-red-500")} />
        {saved ? "Saved" : "Save"}
      </button>
    );
  }
  return (
    <button
      onClick={toggle}
      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-xs backdrop-blur transition-colors hover:bg-white"
      aria-label={saved ? "Remove from saved" : "Save home"}
      aria-pressed={saved}
    >
      <Heart className={cn("h-4 w-4 transition", saved ? "fill-red-500 text-red-500" : "text-ink-800")} strokeWidth={1.75} />
    </button>
  );
}
