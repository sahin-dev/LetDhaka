import { z } from "zod";
import { assertArea, requireAgentProfile } from "@/lib/agents";
import { fail, handler, parseBody } from "@/lib/api";
import { FREE_LISTING_LIMIT } from "@/lib/constants";
import { authedLister, loadManagedListing } from "@/lib/listing-access";
import { goLive } from "@/lib/listings";
import { Listing, Mandate, Notification, Tenancy } from "@/lib/models";
import { markListingRented } from "@/lib/tenancy";

const Body = z.object({ action: z.enum(["pause", "resume", "rented", "renew"]) });

export const POST = handler(async (req, ctx: RouteContext<"/api/listings/[id]/status">) => {
  const { id } = await ctx.params;
  const user = await authedLister();
  const { action } = await parseBody(req, Body);
  const l = await loadManagedListing(id, user);

  const checkLimit = async () => {
    if (l.agent) return;
    const limit = Number(process.env.FREE_LISTING_LIMIT ?? FREE_LISTING_LIMIT);
    const active = await Listing.countDocuments({ owner: user._id, agent: null, status: { $in: ["live", "pending"] }, _id: { $ne: l._id } });
    if (active >= limit) fail(403, `The free plan allows ${limit} active listings.`);
  };

  if (l.moderation?.hold === "agent" && (action === "resume" || action === "renew")) {
    fail(403, `${l.moderation.note || "Paused because of your agent account"}. It can be resumed once that is resolved.`);
  }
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
      if (l.agent) {
        assertArea(await requireAgentProfile(user._id), l.area);
        if (!(await Mandate.exists({ listing: l._id, agent: user._id, status: "active" }))) fail(409, "The owner has not confirmed this arrangement.");
      }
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
      if (l.agent) {
        await Notification.create({ user: l.owner, audience: "landlord", kind: "mandate", title: "Your agent marked your home as rented", body: l.title, link: "/dashboard" });
      }
      return { ok: true, status: "rented", expiresAt: l.expiresAt };
  }
  await l.save();
  return { ok: true, status: l.status, expiresAt: l.expiresAt };
});
