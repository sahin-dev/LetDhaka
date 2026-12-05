import { assertId, handler, fail } from "@/lib/api";
import { Listing, Viewing } from "@/lib/models";
import { buildSlots, normalizeViewing } from "@/lib/schedule";

/** Free viewing slots for the next two weeks. */
export const GET = handler(async (_req, ctx: RouteContext<"/api/listings/[id]/slots">) => {
  const { id } = await ctx.params;
  const listing = await Listing.findById(assertId(id)).select("status viewing").lean();
  if (!listing || listing.status !== "live") fail(404, "This listing is no longer available.");
  const settings = normalizeViewing(listing!.viewing);
  const busy = await Viewing.find({ listing: listing!._id, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } })
    .select("startsAt endsAt")
    .lean();
  return {
    slotMinutes: settings.slotMinutes,
    days: buildSlots(settings, busy),
  };
});
