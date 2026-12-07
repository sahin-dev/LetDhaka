import { z } from "zod";
import { askOwner, assertArea, assertFee, assertSmsAllowed, requireAgentProfile } from "@/lib/agents";
import { fail, handler, parseBody } from "@/lib/api";
import { feeShares, plainFee } from "@/lib/fees";
import { authedLister, loadManagedListing } from "@/lib/listing-access";
import { computeQuality, goLive, moderationFlags, toDTO } from "@/lib/listings";
import { Conversation, Mandate, Message, type ListingDoc } from "@/lib/models";
import { AgentListingExtra, ListingInput, toListingFields } from "@/lib/validation";

type Ctx = RouteContext<"/api/listings/[id]">;

/** Fields that say which home this is. Changing one needs the owner to confirm again. */
const IDENTITY_FIELDS = ["area", "road", "houseNo", "block", "buildingName"] as const;

export const GET = handler(async (_req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await authedLister();
  const listing = await loadManagedListing(id, user);
  return toDTO(listing.toObject() as ListingDoc, { privileged: true });
});

export const PATCH = handler(async (req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await authedLister();
  const listing = await loadManagedListing(id, user);
  const body = await parseBody(req, z.intersection(ListingInput, AgentListingExtra.partial()));
  // The owner cannot be changed by editing, so any name or number sent is dropped.
  const { agentFee: newFee, ownerName, ownerPhone, ...input } = body;
  void ownerName;
  void ownerPhone;

  // What the owner of an agent-managed home has agreed to, and whether this edit goes beyond it.
  let mandate = null;
  let askAgain = false;
  if (listing.agent) {
    const profile = await requireAgentProfile(user._id);
    assertArea(profile, input.area);
    const fee = newFee ?? plainFee(listing.agentFee)!;
    assertFee(fee, input.rent);
    mandate = await Mandate.findOne({ listing: listing._id, agent: user._id, open: true });
    if (!mandate) fail(409, "The owner did not allow this listing. You can delete it.");
    const moved = IDENTITY_FIELDS.some((k) => (listing.get(k) ?? "") !== input[k]);
    const accepted = plainFee(mandate!.fee)!;
    const ownerPaysMore = feeShares(fee, input.rent).owner > feeShares(accepted, input.rent).owner;
    askAgain = !!mandate!.confirmedAt && mandate!.status === "active" && (moved || ownerPaysMore);
    if (askAgain) await assertSmsAllowed(user._id, mandate!.owner);
    if (askAgain || mandate!.status === "pending" || !ownerPaysMore) mandate!.fee = fee;
    listing.agentFee = fee;
  }

  const fields = toListingFields(input);
  listing.set({
    ...fields,
    contact: { ...fields.contact, phone: listing.contact?.phone || user.phone },
    qualityScore: computeQuality(fields as never),
  });

  if (askAgain) mandate!.status = "pending";
  const waitingForOwner = mandate?.status === "pending";
  // A listing a moderator rejected or took down always goes back through the review queue.
  const hold = listing.moderation?.hold ?? null;
  const needsReview = listing.status === "rejected" || hold === "admin";
  if (waitingForOwner) {
    if (listing.status !== "rented") listing.status = "awaiting_owner";
  } else if (needsReview || ["live", "pending"].includes(listing.status)) {
    const flags = await moderationFlags(listing as unknown as ListingDoc);
    if (needsReview) flags.push("resubmitted");
    listing.moderation = { flags, note: "", reviewedBy: null, reviewedAt: null, hold };
    if (flags.length) listing.status = "pending";
    else goLive(listing);
  }
  await listing.save();
  if (mandate) await mandate.save();
  if (askAgain) await askOwner(mandate!._id);
  return { id, status: listing.status, flags: listing.moderation?.flags ?? [], ownerAsked: askAgain };
});

export const DELETE = handler(async (_req, ctx: Ctx) => {
  const { id } = await ctx.params;
  const user = await authedLister();
  const listing = await loadManagedListing(id, user);
  if (listing.agent) {
    if (await Mandate.exists({ listing: listing._id, open: true, confirmedAt: { $ne: null } })) {
      fail(409, "The owner confirmed this arrangement. End your management instead; the listing then goes back to the owner.");
    }
    await Mandate.updateMany({ listing: listing._id, open: true }, { $set: { open: false, status: "ended", endedAt: new Date(), endedBy: "agent" } });
  }
  const convos = await Conversation.find({ listing: listing._id }).select("_id");
  await Message.deleteMany({ conversation: { $in: convos.map((c) => c._id) } });
  await Conversation.deleteMany({ listing: listing._id });
  await listing.deleteOne();
  return { ok: true };
});
