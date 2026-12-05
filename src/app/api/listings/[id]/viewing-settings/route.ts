import { z } from "zod";
import { assertId, authedAs, fail, handler, parseBody } from "@/lib/api";
import { Listing } from "@/lib/models";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Body = z
  .object({
    days: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one day").max(7),
    from: time,
    to: time,
    slotMinutes: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]),
  })
  .refine((v) => v.from < v.to, { message: "End time must be after start time", path: ["to"] });

/** Owner sets when tenants can book visits. */
export const PATCH = handler(async (req, ctx: RouteContext<"/api/listings/[id]/viewing-settings">) => {
  const { id } = await ctx.params;
  const user = await authedAs("landlord");
  const body = await parseBody(req, Body);
  const res = await Listing.updateOne(
    { _id: assertId(id), owner: user._id },
    { $set: { viewing: { ...body, days: [...new Set(body.days)].sort() } } },
  );
  if (res.matchedCount === 0) fail(404, "Listing not found.");
  return { ok: true };
});
