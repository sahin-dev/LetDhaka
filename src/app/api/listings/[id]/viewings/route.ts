import { z } from "zod";
import { assertId, authedAs, fail, handler, parseBody } from "@/lib/api";
import { VIEWING_MAX_OPEN_PER_LISTING } from "@/lib/constants";
import { ensureConversation, postEvent } from "@/lib/conversations";
import { formatDateTime } from "@/lib/format";
import { Listing, User, Viewing } from "@/lib/models";
import { sameId } from "@/lib/roles-on-record";
import { isBookableSlot, normalizeViewing } from "@/lib/schedule";

const Body = z.object({
  startsAt: z.string().datetime(),
  note: z.string().trim().max(500).default(""),
  name: z.string().trim().min(2).max(60).optional(),
});

/** Tenant requests a visit at one of the listing's free slots. */
export const POST = handler(async (req, ctx: RouteContext<"/api/listings/[id]/viewings">) => {
  const { id } = await ctx.params;
  const user = await authedAs("tenant");
  const body = await parseBody(req, Body);
  const listing = await Listing.findById(assertId(id)).select("owner agent agentFee status title viewing").lean();
  if (!listing || listing.status !== "live") fail(404, "This listing is no longer available.");
  if (sameId(listing!.owner, user._id) || sameId(listing!.agent, user._id)) fail(400, "This is your own listing.");
  if (body.name && !user.name) await User.updateOne({ _id: user._id }, { $set: { name: body.name } });

  const settings = normalizeViewing(listing!.viewing);

  const open = await Viewing.countDocuments({ listing: listing!._id, tenant: user._id, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } });
  if (open >= VIEWING_MAX_OPEN_PER_LISTING) fail(429, "You already have upcoming viewings for this home. Cancel one to book another.");

  const startsAt = new Date(body.startsAt);
  const busy = await Viewing.find({ listing: listing!._id, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: new Date() } }).select("startsAt endsAt").lean();
  if (!isBookableSlot(settings, busy, startsAt)) fail(409, "That time is no longer free. Please pick another slot.");

  const convo = await ensureConversation(listing!, user._id);
  const viewing = await Viewing.create({
    listing: listing!._id,
    tenant: user._id,
    landlord: listing!.owner,
    agent: listing!.agent ?? null,
    conversation: convo._id,
    startsAt,
    endsAt: new Date(startsAt.getTime() + settings.slotMinutes * 60_000),
    note: body.note,
    proposedBy: "tenant",
  });

  await postEvent(
    convo._id,
    { id: user._id, role: "tenant" },
    `Requested a visit on ${formatDateTime(startsAt)}${body.note ? `. Note: ${body.note}` : ""}`,
    { kind: "viewing", title: `${user.name || "A tenant"} wants to visit “${listing!.title}”`, link: "/viewings" },
  );
  return { id: String(viewing._id), conversationId: String(convo._id) };
});
