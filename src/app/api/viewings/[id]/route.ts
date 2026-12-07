import { z } from "zod";
import { assertId, assertMode, authed, fail, handler, parseBody } from "@/lib/api";
import { postEvent } from "@/lib/conversations";
import { formatDateTime } from "@/lib/format";
import { Conversation, Listing, Viewing } from "@/lib/models";
import { modeForSide, sideOf } from "@/lib/roles-on-record";
import { isBookableSlot, normalizeViewing } from "@/lib/schedule";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), reply: z.string().trim().max(500).default("") }),
  z.object({ action: z.literal("decline"), reply: z.string().trim().max(500).default("") }),
  z.object({ action: z.literal("propose"), startsAt: z.string().datetime(), reply: z.string().trim().max(500).default("") }),
  z.object({ action: z.literal("accept") }),
  z.object({ action: z.literal("cancel"), reply: z.string().trim().max(500).default("") }),
  z.object({ action: z.literal("complete") }),
]);

/**
 * The viewing workflow. Whoever proposed the current time waits for the other person:
 *   tenant requests → owner confirms / declines / proposes another time → tenant accepts.
 * Either side can cancel an upcoming viewing; the owner marks it done afterwards.
 */
export const POST = handler(async (req, ctx: RouteContext<"/api/viewings/[id]">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const body = await parseBody(req, Body);
  const v = await Viewing.findById(assertId(id));
  if (!v) fail(404, "Viewing not found.");
  // The "landlord" side of a viewing is whoever handles the listing: the agent where there is one.
  const role = sideOf(v!, user._id);
  if (!role) fail(404, "Viewing not found.");
  assertMode(user, modeForSide(v!, role!));
  const viewing = v!;
  const handlerName = viewing.agent ? "agent" : "owner";
  const now = new Date();
  const actor = { id: user._id, role: role! };
  const link = "/viewings";
  const reply = "reply" in body && body.reply ? body.reply : "";
  const open = ["requested", "confirmed"].includes(viewing.status);

  switch (body.action) {
    case "confirm": {
      if (role !== "landlord") fail(403, "Only the owner can confirm.");
      if (viewing.status !== "requested" || viewing.proposedBy !== "tenant") fail(409, "This viewing is not waiting for your confirmation.");
      if (viewing.startsAt < now) fail(409, "This time has already passed. Propose a new time instead.");
      viewing.status = "confirmed";
      viewing.reply = reply;
      await viewing.save();
      await Conversation.updateOne({ _id: viewing.conversation, status: { $in: ["new", "contacted"] } }, { $set: { status: "visit" } });
      await postEvent(viewing.conversation, actor, `Confirmed the visit on ${formatDateTime(viewing.startsAt)}${reply ? `. ${reply}` : ""}`, {
        kind: "viewing",
        title: "Your visit is confirmed",
        link,
      });
      break;
    }
    case "decline": {
      if (role !== "landlord") fail(403, "Only the owner can decline.");
      if (viewing.status !== "requested") fail(409, "Only pending requests can be declined.");
      viewing.status = "declined";
      viewing.reply = reply;
      await viewing.save();
      await postEvent(viewing.conversation, actor, `Declined the visit on ${formatDateTime(viewing.startsAt)}${reply ? `. ${reply}` : ""}`, {
        kind: "viewing",
        title: `The ${handlerName} could not do your visit`,
        link,
      });
      break;
    }
    case "propose": {
      if (role !== "landlord") fail(403, "Only the owner can propose a new time. Cancel and book another slot instead.");
      if (!open) fail(409, "This viewing is closed.");
      const listing = await Listing.findById(viewing.listing).select("viewing").lean();
      const settings = normalizeViewing(listing?.viewing);
      const startsAt = new Date(body.startsAt);
      const busy = await Viewing.find({ _id: { $ne: viewing._id }, listing: viewing.listing, status: { $in: ["requested", "confirmed"] }, endsAt: { $gt: now } })
        .select("startsAt endsAt")
        .lean();
      if (!isBookableSlot(settings, busy, startsAt)) fail(409, "That time is not free in your viewing hours.");
      viewing.startsAt = startsAt;
      viewing.endsAt = new Date(startsAt.getTime() + settings.slotMinutes * 60_000);
      viewing.status = "requested";
      viewing.proposedBy = "landlord";
      viewing.reply = reply;
      await viewing.save();
      await postEvent(viewing.conversation, actor, `Proposed a new time for the visit: ${formatDateTime(startsAt)}${reply ? `. ${reply}` : ""}`, {
        kind: "viewing",
        title: `The ${handlerName} proposed a new viewing time`,
        link,
      });
      break;
    }
    case "accept": {
      if (role !== "tenant") fail(403, "Only the tenant can accept a proposed time.");
      if (viewing.status !== "requested" || viewing.proposedBy !== "landlord") fail(409, "There is no new time to accept.");
      if (viewing.startsAt < now) fail(409, "This time has already passed. Please book another slot.");
      viewing.status = "confirmed";
      await viewing.save();
      await Conversation.updateOne({ _id: viewing.conversation, status: { $in: ["new", "contacted"] } }, { $set: { status: "visit" } });
      await postEvent(viewing.conversation, actor, `Accepted the visit on ${formatDateTime(viewing.startsAt)}`, {
        kind: "viewing",
        title: "Viewing confirmed",
        link,
      });
      break;
    }
    case "cancel": {
      if (!open) fail(409, "This viewing is already closed.");
      viewing.status = "cancelled";
      viewing.cancelledBy = role!;
      viewing.reply = reply || viewing.reply;
      await viewing.save();
      await postEvent(viewing.conversation, actor, `Cancelled the visit on ${formatDateTime(viewing.startsAt)}${reply ? `. ${reply}` : ""}`, {
        kind: "viewing",
        title: `${role === "tenant" ? "The tenant" : `The ${handlerName}`} cancelled a viewing`,
        link,
      });
      break;
    }
    case "complete": {
      if (role !== "landlord") fail(403, "Only the owner can mark a viewing as done.");
      if (viewing.status !== "confirmed" || viewing.startsAt > now) fail(409, "Only confirmed viewings that have started can be marked as done.");
      viewing.status = "completed";
      await viewing.save();
      break;
    }
  }
  return { ok: true, status: viewing.status };
});
