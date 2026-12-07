import type { Metadata } from "next";
import { getArea, distanceKm } from "@/lib/areas";
import { publicRenterPage } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import {
  buildQuery,
  computeMatch,
  describeFilters,
  expireStale,
  hasPreferences,
  parseFilters,
  sortSpec,
  toDTO,
  type ListingDTO,
  type Match,
} from "@/lib/listings";
import { Listing, type ListingDoc } from "@/lib/models";
import { SearchView } from "./search-view";

const PAGE_SIZE = 18;

export async function generateMetadata({ searchParams }: PageProps<"/search">): Promise<Metadata> {
  const f = parseFilters(await searchParams);
  const area = getArea(f.area);
  return {
    title: describeFilters(f),
    description: area
      ? `Browse verified rental homes in ${area.name} (${area.nameBn}), Dhaka, with full monthly costs shown.`
      : "Browse verified rental homes across Dhaka with full monthly costs shown.",
  };
}

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const sp = await searchParams;
  const f = parseFilters(sp);
  await connectDB();
  const user = await publicRenterPage("/search"); // the layout has already sent other accounts away
  await expireStale();
  const prefs = hasPreferences(user?.preferences) ? user!.preferences : null;

  const query = buildQuery(f);
  const total = await Listing.countDocuments(query);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(f.page, pages);

  let items: { l: ListingDTO; match: Match | null }[];
  const inMemorySort = (f.sort === "recommended" && prefs) || (f.sort === "nearest" && f.near);
  if (inMemorySort) {
    // Rank a bounded candidate set in memory (personal match score or distance).
    const docs = await Listing.find(query).sort(sortSpec("recommended")).limit(400).lean<ListingDoc[]>();
    const scored = docs.map((d) => {
      const l = toDTO(d);
      return { l, match: prefs ? computeMatch(l, prefs) : null };
    });
    if (f.sort === "nearest" && f.near) scored.sort((a, b) => distanceKm(f.near!, a.l) - distanceKm(f.near!, b.l));
    else scored.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
    items = scored.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  } else {
    const docs = await Listing.find(query)
      .sort(sortSpec(f.sort))
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean<ListingDoc[]>();
    items = docs.map((d) => {
      const l = toDTO(d);
      return { l, match: prefs ? computeMatch(l, prefs) : null };
    });
  }

  // Radius search: the map shows every home inside the circle, not just the current page.
  let mapPoints: { id: string; lat: number; lng: number; price: number; title: string }[] | undefined;
  if (f.near) {
    const all = await Listing.find(query).sort(sortSpec("recommended")).limit(300).lean<ListingDoc[]>();
    mapPoints = all.map((d) => {
      const l = toDTO(d);
      return { id: l.id, lat: l.lat, lng: l.lng, price: l.rent, title: l.title };
    });
  }

  return (
    <SearchView
      mapPoints={mapPoints}
      filters={{ ...f, page }}
      title={describeFilters(f)}
      items={items}
      total={total}
      pages={pages}
      favourites={(user?.favourites ?? []).map(String)}
      signedIn={!!user}
      personalized={!!prefs}
    />
  );
}
