import { z } from "zod";
import { assertId, authedAs, fail, handler, parseBody } from "@/lib/api";
import { ELIGIBILITY_KEYS } from "@/lib/constants";
import { ensureConversation } from "@/lib/conversations";
import { flagMessage } from "@/lib/message-flags";
import { Conversation, Listing, Message, Notification, User } from "@/lib/models";
import { managerMode, managerOf, sameId } from "@/lib/roles-on-record";

const Body = z.object({
  message: z.string().trim().min(2, "Write a short message").max(2000),
  householdType: z.enum(ELIGIBILITY_KEYS).nullable().optional(),
  members: z.number().int().min(1).max(20).nullable().optional(),
  occupation: z.string().trim().max(80).optional(),
  moveIn: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
  name: z.string().trim().min(2).max(60).optional(),
});

/** Starts (or continues) a lead conversation with whoever handles the listing: the agent if there is one. */
export const POST = handler(async (req, ctx: RouteContext<"/api/listings/[id]/contact">) => {
  const { id } = await ctx.params;
  const user = await authedAs("tenant");
  const body = await parseBody(req, Body);
  const listing = await Listing.findById(assertId(id));
  if (!listing || listing.status !== "live") fail(404, "This listing is no longer available.");
  const l = listing!;
  if (sameId(l.owner, user._id) || sameId(l.agent, user._id)) fail(400, "This is your own listing.");
  if (body.name && !user.name) await User.updateOne({ _id: user._id }, { $set: { name: body.name } });

  const isNew = !(await Conversation.exists({ listing: l._id, tenant: user._id, agent: l.agent ?? null }));
  const convo = await ensureConversation(l, user._id, {
    householdType: body.householdType ?? "",
    members: body.members ?? null,
    occupation: body.occupation ?? "",
    moveIn: body.moveIn ? new Date(`${body.moveIn}-01T00:00:00Z`) : null,
  });

  await Message.create({ conversation: convo._id, sender: user._id, body: body.message, ...flagMessage(body.message, !!l.agent) });
  convo.lastMessage = body.message;
  convo.lastMessageAt = new Date();
  convo.unreadLandlord += 1;
  await convo.save();

  await Notification.create({
    user: managerOf(l),
    audience: managerMode(l),
    kind: isNew ? "lead" : "message",
    title: isNew ? `New enquiry for “${l.title}”` : `New message from ${user.name || "a tenant"}`,
    body: body.message.slice(0, 140),
    link: `/messages/${convo._id}`,
  });

  return { conversationId: String(convo._id) };
});
