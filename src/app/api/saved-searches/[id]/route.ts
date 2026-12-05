import { assertId, authedAs, handler } from "@/lib/api";
import { SavedSearch } from "@/lib/models";

export const DELETE = handler(async (_req, ctx: RouteContext<"/api/saved-searches/[id]">) => {
  const { id } = await ctx.params;
  const user = await authedAs("tenant");
  await SavedSearch.deleteOne({ _id: assertId(id), user: user._id });
  return { ok: true };
});
