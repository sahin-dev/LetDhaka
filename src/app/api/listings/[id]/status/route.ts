import { z } from "zod";
import { assertId, authedAs, fail, handler, parseBody } from "@/lib/api";
import { FREE_LISTING_LIMIT } from "@/lib/constants";
import { goLive } from "@/lib/listings";
import { Listing, Tenancy } from "@/lib/models";
import { markListingRented } from "@/lib/tenancy";

const Body = z.object({ action: z.enum(["pause", "resume", "rented", "renew"]) });

export const POST = handler(async (req, ctx: RouteContext<"/api/listings/[id]/status">) => {
  const { id } = await ctx.params;
  const user = await authedAs("landlord");
  const { action } = await parseBody(req, Body);
  const listing = await Listing.findById(assertId(id));
  if (!listing) fail(404, "Listing not found.");
  const l = listing!;
  if (String(l.owner) !== String(user._id)) fail(403, "Not your listing.");

  const checkLimit = async () => {
    if (user.isAgent) return;
    const limit = Number(process.env.FREE_LISTING_LIMIT ?? FREE_LISTING_LIMIT);
    const active = await Listing.countDocuments({ owner: user._id, status: { $in: ["live", "pending"] }, _id: { $ne: l._id } });
    if (active >= limit) fail(403, `The free plan allows ${limit} active listings.`);
  };

  if (l.moderation?.hold && (action === "resume" || action === "renew")) {
    fail(403, `ToLet Dhaka took this listing down${l.moderation.note ? `: ${l.moderation.note}` : ""}. Edit it to send it for review, or contact support.`);
  }

  switch (action) {
    case "pause":
      if (l.status !== "live") fail(400, "Only live listings can be paused.");
      l.status = "paused";
      break;
    case "resume":
    case "renew":
      if (!["live", "paused", "expired", "rented"].includes(l.status)) fail(400, "This listing is waiting for review.");
      if (l.status !== "live") await checkLimit();
      if (l.status === "rented") {
        // A home with a running tenancy can only be relisted once notice has been given.
        const t = await Tenancy.findOne({ listing: l._id, status: { $in: ["active", "notice"] } }).lean();
        if (t?.status === "active") fail(409, "This home has an active tenancy. It can be relisted once notice has been given or the tenancy has ended.");
        if (t?.notice?.moveOutDate) {
          const free = new Date(`${t.notice.moveOutDate}T00:00:00+06:00`);
          if (free > new Date()) l.availableFrom = free;
        }
      }
      goLive(l);
      l.rentedAt = null;
      break;
    case "rented":
      if (!["live", "paused", "expired"].includes(l.status)) fail(400, "Only listed homes can be marked as rented.");
      // Rented outside ToLet Dhaka: take it off the market and tell everyone who asked about it.
      await markListingRented(l._id, { byOwner: true });
      return { ok: true, status: "rented", expiresAt: l.expiresAt };
  }
  await l.save();
  return { ok: true, status: l.status, expiresAt: l.expiresAt };
});
