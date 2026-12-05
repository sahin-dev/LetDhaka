import { assertId, authedAs, fail, handler } from "@/lib/api";
import { PHONE_REVEALS_PER_DAY } from "@/lib/constants";
import { Listing, User, type ListingDoc } from "@/lib/models";

/** Reveals the landlord's number to a signed-in, phone-verified user (SRS FR-COMM-07), with a daily cap against scraping. */
export const POST = handler(async (_req, ctx: RouteContext<"/api/listings/[id]/phone">) => {
  const { id } = await ctx.params;
  const user = await authedAs("tenant");
  const listing = await Listing.findById(assertId(id))
    .populate("owner", "phone")
    .lean<Omit<ListingDoc, "owner"> & { owner: { phone: string } }>();
  if (!listing || listing.status !== "live") fail(404, "This listing is not available.");
  if (!listing!.contact?.allowCall) fail(403, "The owner prefers chat. Send a message instead.");

  const since = Date.now() - 86_400_000;
  const recent = user.phoneReveals.filter((r) => r.at && new Date(r.at).getTime() > since);
  const already = recent.some((r) => String(r.listing) === id);
  if (!already) {
    if (recent.length >= PHONE_REVEALS_PER_DAY) fail(429, "You have reached today's limit for viewing numbers. Try chat instead.");
    await User.updateOne(
      { _id: user._id },
      { $push: { phoneReveals: { $each: [{ listing: listing!._id, at: new Date() }], $slice: -50 } } },
    );
    await Listing.updateOne({ _id: id }, { $inc: { "stats.phoneReveals": 1 } });
  }
  return {
    phone: listing!.contact?.phone || listing!.owner.phone,
    callFrom: listing!.contact?.callFrom,
    callTo: listing!.contact?.callTo,
  };
});
