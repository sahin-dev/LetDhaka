import { assertId, authedAs, fail, handler, parseBody } from "@/lib/api";
import { computeQuality, goLive, moderationFlags, toDTO } from "@/lib/listings";
import { Conversation, Listing, Message, type ListingDoc } from "@/lib/models";
import { ListingInput, toListingFields } from "@/lib/validation";

type Ctx = RouteContext<"/api/listings/[id]">;

export const GET = handler(async (_req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await authedAs("landlord");
  const doc = await Listing.findById(assertId(id)).lean<ListingDoc>();
  if (!doc) fail(404, "Listing not found.");
  if (String(doc!.owner) !== String(user._id)) fail(403, "Not your listing.");
  return toDTO(doc!, { privileged: true });
});

export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await authedAs("landlord");
  const listing = await Listing.findById(assertId(id));
  if (!listing) fail(404, "Listing not found.");
  if (String(listing!.owner) !== String(user._id)) fail(403, "Not your listing.");

  const input = await parseBody(req, ListingInput);
  const fields = toListingFields(input);
  listing!.set({
    ...fields,
    contact: { ...fields.contact, phone: listing!.contact?.phone || user.phone },
    qualityScore: computeQuality(fields as never),
  });

  // A listing a moderator rejected or took down always goes back through the review queue.
  const hold = listing!.moderation?.hold ?? null;
  const needsReview = listing!.status === "rejected" || hold === "admin";
  if (needsReview || ["live", "pending"].includes(listing!.status)) {
    const flags = await moderationFlags(listing as unknown as ListingDoc);
    if (needsReview) flags.push("resubmitted");
    listing!.moderation = { flags, note: "", reviewedBy: null, reviewedAt: null, hold };
    if (flags.length) listing!.status = "pending";
    else goLive(listing!);
  }
  await listing!.save();
  return { id, status: listing!.status, flags: listing!.moderation?.flags ?? [] };
});

export const DELETE = handler(async (_req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await authedAs("landlord");
  const listing = await Listing.findById(assertId(id));
  if (!listing) fail(404, "Listing not found.");
  if (String(listing!.owner) !== String(user._id)) fail(403, "Not your listing.");
  const convos = await Conversation.find({ listing: listing!._id }).select("_id");
  await Message.deleteMany({ conversation: { $in: convos.map((c) => c._id) } });
  await Conversation.deleteMany({ listing: listing!._id });
  await listing!.deleteOne();
  return { ok: true };
});
