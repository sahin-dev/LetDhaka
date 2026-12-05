import Link from "next/link";
import { UNIT_TYPES } from "@/lib/constants";
import { formatBDT, isWithinDays, timeAgo } from "@/lib/format";
import type { ListingDTO, Match } from "@/lib/listings";
import { FavouriteButton } from "./favourite-button";
import { cn } from "./ui";

export function ListingCard({
  l,
  match,
  saved = false,
  highlighted = false,
  compact = false,
  canSave = true,
}: {
  l: ListingDTO;
  match?: Match | null;
  saved?: boolean;
  highlighted?: boolean;
  compact?: boolean;
  /** Saving homes is a tenant-account feature; owner and admin accounts see the card without the heart. */
  canSave?: boolean;
}) {
  const isNew = isWithinDays(l.publishedAt, 3);
  const extra = l.totalMonthlyCost - l.rent;
  const specs = [
    l.bedrooms > 0 && `${l.bedrooms} bed`,
    l.bathrooms > 0 && `${l.bathrooms} bath`,
    l.sizeSqft && `${l.sizeSqft.toLocaleString("en-IN")} sq ft`,
  ].filter(Boolean);
  return (
    <Link href={`/listings/${l.id}`} className={cn("group block rounded-lg", highlighted && "ring-2 ring-ink-900 ring-offset-4 ring-offset-ink-50")}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-ink-200">
        {l.images[0] && (
          <img
            src={l.images[0].replace("w=1400", "w=720")}
            alt={l.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 ease-out group-hover:scale-[1.03]"
          />
        )}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-2.5">
          <div className="flex flex-wrap gap-1">
            {isNew && <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-ink-900 shadow-xs">New</span>}
            {l.isAgent && <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-ink-900 shadow-xs">Agent</span>}
          </div>
          {canSave && <FavouriteButton listingId={l.id} initial={saved} />}
        </div>
        {match && (
          <div className="num absolute bottom-2.5 left-2.5 rounded bg-ink-900/85 px-1.5 py-0.5 text-[11px] font-medium text-white backdrop-blur">
            {match.score}% match
          </div>
        )}
        {l.images.length > 1 && (
          <div className="num absolute bottom-2.5 right-2.5 rounded bg-ink-900/60 px-1.5 py-0.5 text-[11px] font-medium text-white backdrop-blur">{l.images.length}</div>
        )}
      </div>

      <div className={compact ? "pt-2.5" : "pt-3"}>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="line-clamp-1 text-[15px] font-medium text-ink-900 group-hover:underline group-hover:decoration-ink-300 group-hover:underline-offset-4">
            {l.areaName}
            {l.road ? <span className="font-normal text-ink-500">, {l.road}</span> : null}
          </h3>
          <span className="shrink-0 text-xs text-ink-500">{l.publishedAt ? timeAgo(l.publishedAt) : ""}</span>
        </div>
        <p className="mt-0.5 line-clamp-1 text-sm text-ink-600">{l.title}</p>
        <p className="mt-0.5 text-[13px] text-ink-500">{[UNIT_TYPES[l.type], ...specs].join(" · ")}</p>
        <p className="num mt-2 text-[15px] text-ink-900">
          <span className="font-semibold">{formatBDT(l.rent)}</span>
          <span className="text-ink-500"> / month</span>
          {extra > 0 && <span className="text-[13px] text-ink-500"> · {formatBDT(l.totalMonthlyCost)} all-in</span>}
        </p>
        {match && match.reasons.length > 0 && !compact && <p className="mt-1.5 line-clamp-1 text-[13px] text-brand-800">{match.reasons.join(" · ")}</p>}
      </div>
    </Link>
  );
}

export function ListingCardSkeleton() {
  return (
    <div>
      <div className="aspect-[4/3] animate-pulse rounded-lg bg-ink-200/70" />
      <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-ink-200/70" />
      <div className="mt-2 h-4 w-3/4 animate-pulse rounded bg-ink-200/70" />
      <div className="mt-2 h-4 w-1/3 animate-pulse rounded bg-ink-200/70" />
    </div>
  );
}
