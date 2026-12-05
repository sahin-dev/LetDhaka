import type { Metadata } from "next";
import { Heart } from "lucide-react";
import { ListingCard } from "@/components/listing-card";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { requireMode } from "@/lib/auth";
import { computeMatch, hasPreferences, toDTO } from "@/lib/listings";
import { Listing, SavedSearch, type ListingDoc } from "@/lib/models";
import { SavedSearches } from "./saved-searches";

export const metadata: Metadata = { title: "Saved" };

export default async function SavedPage() {
  const user = await requireMode("tenant", "/saved");
  const [docs, searches] = await Promise.all([
    Listing.find({ _id: { $in: user.favourites } }).lean<ListingDoc[]>(),
    SavedSearch.find({ user: user._id }).sort({ createdAt: -1 }).lean(),
  ]);
  const prefs = hasPreferences(user.preferences) ? user.preferences : null;
  const order = new Map(user.favourites.map((id, i) => [String(id), i]));
  const items = docs
    .filter((d) => ["live", "paused", "rented", "expired"].includes(d.status))
    .sort((a, b) => (order.get(String(b._id)) ?? 0) - (order.get(String(a._id)) ?? 0))
    .map((d) => toDTO(d));

  return (
    <div className="container-page py-10">
      <PageHeader title="Saved" subtitle="Your shortlist and the searches you get alerts for." />

      <section className="mt-8">
        <h2 className="text-lg font-semibold text-ink-900">Saved searches</h2>
        <div className="mt-3">
          <SavedSearches initial={searches.map((s) => ({ id: String(s._id), label: s.label, query: s.query }))} />
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-lg font-semibold text-ink-900">Shortlisted homes · {items.length}</h2>
        {items.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Heart className="h-6 w-6" />}
              title="No saved homes yet"
              body="Tap the heart on any listing to keep it here and compare later."
              action={<ButtonLink href="/search">Start searching</ButtonLink>}
            />
          </div>
        ) : (
          <div className="mt-5 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((l) => (
              <div key={l.id} className={l.status !== "live" ? "opacity-60" : ""}>
                <ListingCard l={l} saved match={prefs && l.status === "live" ? computeMatch(l, prefs) : null} />
                {l.status !== "live" && <p className="mt-2 text-sm font-medium text-amber-700">No longer available</p>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
