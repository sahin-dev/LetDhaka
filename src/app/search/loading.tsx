import { ListingCardSkeleton } from "@/components/listing-card";

export default function Loading() {
  return (
    <div>
      <div className="h-[65px] border-b border-ink-200/70 bg-white" />
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        <div className="h-7 w-72 animate-pulse rounded-lg bg-ink-200/60" />
        <div className="mt-6 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <ListingCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}
