import type { Metadata } from "next";
import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { ListingCard } from "@/components/listing-card";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { getArea } from "@/lib/areas";
import { publicRenterPage } from "@/lib/auth";
import { ELIGIBILITY, type Eligibility } from "@/lib/constants";
import { connectDB } from "@/lib/db";
import { formatBDT } from "@/lib/format";
import { computeMatch, expireStale, feedQuery, hasPreferences, toDTO } from "@/lib/listings";
import { Listing, type ListingDoc } from "@/lib/models";

export const metadata: Metadata = { title: "Homes picked for you" };

export default async function ForYouPage() {
  await connectDB();
  const user = await publicRenterPage("/for-you");

  if (!user || !hasPreferences(user.preferences)) {
    return (
      <div className="container-page max-w-3xl py-16">
        <EmptyState
          title="Get homes ranked for you"
          body="Tell us your budget, who is moving and where you work. We'll rank every listing by how well it fits and tell you why."
          action={
            <ButtonLink href={user ? "/preferences" : "/login?next=/preferences"} size="lg">
              {user ? "Set my preferences" : "Log in to get started"}
            </ButtonLink>
          }
        />
      </div>
    );
  }

  await expireStale();
  const p = user.preferences!;
  const docs = await Listing.find(feedQuery(p)).sort({ publishedAt: -1 }).limit(400).lean<ListingDoc[]>();
  const ranked = docs
    .map((d) => {
      const l = toDTO(d);
      return { l, match: computeMatch(l, p) };
    })
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, 24);
  const favs = new Set(user.favourites.map(String));

  const summary = [
    p.householdType && ELIGIBILITY[p.householdType as Eligibility],
    p.budgetMax && `up to ${formatBDT(p.budgetMax)}`,
    p.areas?.length && p.areas.map((a) => getArea(a)?.name).filter(Boolean).slice(0, 3).join(", "),
    p.workArea && `near ${getArea(p.workArea)?.name}`,
  ].filter(Boolean);

  return (
    <div className="container-page py-10">
      <PageHeader
        title={`Picked for you${user.name ? `, ${user.name.split(" ")[0]}` : ""}`}
        subtitle={<>Ranked by budget, location, commute, household fit and must-haves. {summary.length > 0 && <span className="text-ink-700">{summary.join(" · ")}</span>}</>}
        actions={
          <ButtonLink href="/preferences" variant="secondary" size="sm">
            <SlidersHorizontal className="h-4 w-4" /> Edit preferences
          </ButtonLink>
        }
      />
      {ranked.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="No homes fit your preferences right now"
            body="Try a higher budget or more areas. New homes are added every day."
            action={<Link href="/preferences" className="font-semibold text-brand-700">Adjust preferences</Link>}
          />
        </div>
      ) : (
        <div className="mt-8 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {ranked.map(({ l, match }) => (
            <ListingCard key={l.id} l={l} match={match} saved={favs.has(l.id)} />
          ))}
        </div>
      )}
    </div>
  );
}
