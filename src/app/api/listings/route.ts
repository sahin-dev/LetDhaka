import { z } from "zod";
import { askOwner, assertArea, assertFee, assertSmsAllowed, findOrCreateOwner, publish, requireAgentProfile } from "@/lib/agents";
import { fail, handler, parseBody } from "@/lib/api";
import { FREE_LISTING_LIMIT } from "@/lib/constants";
import { authedLister } from "@/lib/listing-access";
import { buildQuery, computeQuality, expireStale, parseFilters, sortSpec, toDTO } from "@/lib/listings";
import { Listing, Mandate, type ListingDoc } from "@/lib/models";
import { AgentListingExtra, ListingInput, toListingFields } from "@/lib/validation";

/** Search API (used by the map view and infinite lists). */
export const GET = handler(async (req) => {
  await expireStale();
  const f = parseFilters(new URL(req.url).searchParams);
  const docs = await Listing.find(buildQuery(f)).sort(sortSpec(f.sort)).limit(200).lean<ListingDoc[]>();
  return { items: docs.map((d) => toDTO(d)) };
});

/**
 * An owner lists their own home. An agent lists a home for its owner: only in an approved area,
 * with a charge within the limit, and nothing is published until the owner confirms.
 */
export const POST = handler(async (req) => {
  const user = await authedLister();

  if (user.activeRole === "agent") {
    const body = await parseBody(req, z.intersection(ListingInput, AgentListingExtra));
    const { agentFee, ownerName, ownerPhone, ...input } = body;
    const profile = await requireAgentProfile(user._id);
    assertArea(profile, input.area);
    assertFee(agentFee, input.rent);
    const owner = await findOrCreateOwner(user, ownerPhone, ownerName);
    await assertSmsAllowed(user._id, owner._id);

    const fields = toListingFields(input);
    const listing = await Listing.create({
      ...fields,
      owner: owner._id,
      agent: user._id,
      agentFee,
      status: "awaiting_owner",
      contact: { ...fields.contact, phone: user.phone },
      qualityScore: computeQuality(fields as never),
    });
    const mandate = await Mandate.create({ listing: listing._id, agent: user._id, owner: owner._id, ownerName, fee: agentFee });
    await askOwner(mandate._id);
    return { id: String(listing._id), status: listing.status, flags: [], mandateId: String(mandate._id) };
  }

  const input = await parseBody(req, ListingInput);
  const limit = Number(process.env.FREE_LISTING_LIMIT ?? FREE_LISTING_LIMIT);
  const active = await Listing.countDocuments({ owner: user._id, agent: null, status: { $in: ["live", "pending"] } });
  if (active >= limit) {
    fail(403, `The free plan allows ${limit} active listings. Mark one as rented or pause it to post another.`);
  }

  const fields = toListingFields(input);
  const listing = new Listing({
    ...fields,
    owner: user._id,
    status: "pending",
    contact: { ...fields.contact, phone: user.phone },
    qualityScore: computeQuality(fields as never),
  });
  const flags = await publish(listing);
  return { id: String(listing._id), status: listing.status, flags };
});
