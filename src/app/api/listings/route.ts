import { authedAs, fail, handler, parseBody } from "@/lib/api";
import { FREE_LISTING_LIMIT } from "@/lib/constants";
import { buildQuery, computeQuality, expireStale, goLive, moderationFlags, notifySavedSearches, parseFilters, sortSpec, toDTO } from "@/lib/listings";
import { Listing, type ListingDoc } from "@/lib/models";
import { ListingInput, toListingFields } from "@/lib/validation";

/** Search API (used by the map view and infinite lists). */
export const GET = handler(async (req) => {
  await expireStale();
  const f = parseFilters(new URL(req.url).searchParams);
  const docs = await Listing.find(buildQuery(f)).sort(sortSpec(f.sort)).limit(200).lean<ListingDoc[]>();
  return { items: docs.map((d) => toDTO(d)) };
});

export const POST = handler(async (req) => {
  const user = await authedAs("landlord");
  const input = await parseBody(req, ListingInput);

  const limit = Number(process.env.FREE_LISTING_LIMIT ?? FREE_LISTING_LIMIT);
  if (!user.isAgent) {
    const active = await Listing.countDocuments({ owner: user._id, status: { $in: ["live", "pending"] } });
    if (active >= limit) {
      fail(403, `The free plan allows ${limit} active listings. Mark one as rented or pause it to post another.`);
    }
  }

  const fields = toListingFields(input);
  const listing = new Listing({
    ...fields,
    owner: user._id,
    isAgent: user.isAgent,
    status: "pending",
    contact: { ...fields.contact, phone: user.phone },
    qualityScore: computeQuality(fields as never),
  });
  const flags = await moderationFlags(listing as unknown as ListingDoc);
  listing.moderation = { flags, note: "", reviewedBy: null, reviewedAt: null };
  if (flags.length === 0) goLive(listing);
  await listing.save();

  if (listing.status === "live") await notifySavedSearches(listing._id, user._id);

  return { id: String(listing._id), status: listing.status, flags };
});
