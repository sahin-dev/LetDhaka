import { assertId, authedAs, fail, handler } from "@/lib/api";
import { Listing, User } from "@/lib/models";

export const POST = handler(async (_req, ctx: RouteContext<"/api/listings/[id]/favourite">) => {
  const { id } = await ctx.params;
  const user = await authedAs("tenant");
  if (!(await Listing.exists({ _id: assertId(id) }))) fail(404, "Listing not found.");

  const saved = user.favourites.some((f) => String(f) === id);
  if (saved) {
    await User.updateOne({ _id: user._id }, { $pull: { favourites: id } });
    await Listing.updateOne({ _id: id }, { $inc: { "stats.saves": -1 } });
  } else {
    await User.updateOne({ _id: user._id }, { $addToSet: { favourites: id } });
    await Listing.updateOne({ _id: id }, { $inc: { "stats.saves": 1 } });
  }
  return { saved: !saved };
});
