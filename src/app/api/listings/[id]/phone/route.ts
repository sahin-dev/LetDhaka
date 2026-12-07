import { assertId, authedAs, fail, handler } from "@/lib/api";
import { PHONE_REVEALS_PER_DAY } from "@/lib/constants";
import { Listing, User, type ListingDoc } from "@/lib/models";
import { managerOf } from "@/lib/roles-on-record";

/**
 * Reveals the number of whoever handles the listing to a signed-in, phone-verified user (SRS FR-COMM-07),
 * with a daily cap against scraping. With an agent this is only ever the agent's number.
 */
export const POST = handler(async (_req, ctx: RouteContext<"/api/listings/[id]/phone">) => {
  const { id } = await ctx.params;
  const user = await authedAs("tenant");
  const listing = await Listing.findById(assertId(id)).lean<ListingDoc>();
  if (!listing || listing.status !== "live") fail(404, "This listing is not available.");
  const l = listing!;
  if (!l.contact?.allowCall) fail(403, `The ${l.agent ? "agent" : "owner"} prefers chat. Send a message instead.`);

  const since = Date.now() - 86_400_000;
  const recent = user.phoneReveals.filter((r) => r.at && new Date(r.at).getTime() > since);
  const already = recent.some((r) => String(r.listing) === id);
  if (!already) {
    if (recent.length >= PHONE_REVEALS_PER_DAY) fail(429, "You have reached today's limit for viewing numbers. Try chat instead.");
    await User.updateOne(
      { _id: user._id },
      { $push: { phoneReveals: { $each: [{ listing: l._id, at: new Date() }], $slice: -50 } } },
    );
    await Listing.updateOne({ _id: id }, { $inc: { "stats.phoneReveals": 1 } });
  }
  const phone = l.contact?.phone || (await User.findById(managerOf(l)).select("phone").lean())?.phone;
  return { phone, callFrom: l.contact?.callFrom, callTo: l.contact?.callTo };
});
