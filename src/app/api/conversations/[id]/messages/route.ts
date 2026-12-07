import { z } from "zod";
import { assertId, assertMode, authed, fail, handler, parseBody } from "@/lib/api";
import { flagMessage } from "@/lib/message-flags";
import { Conversation, Message, Notification } from "@/lib/models";
import { managerMode, managerOf, modeForSide, sideOf } from "@/lib/roles-on-record";
import type { UserDoc } from "@/lib/models";

async function loadConversation(id: string, user: UserDoc) {
  const convo = await Conversation.findById(assertId(id));
  if (!convo) fail(404, "Conversation not found.");
  const role = sideOf(convo!, user._id);
  if (!role) fail(403, "Not your conversation.");
  assertMode(user, modeForSide(convo!, role!));
  return { convo: convo!, role: role! };
}

/** Polled by the chat view. `?after=<ISO date>` returns only newer messages. */
export const GET = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/messages">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const { convo, role } = await loadConversation(id, user);
  const after = new URL(req.url).searchParams.get("after");
  const filter: Record<string, unknown> = { conversation: convo._id };
  if (after && !Number.isNaN(Date.parse(after))) filter.createdAt = { $gt: new Date(after) };
  const messages = await Message.find(filter).sort({ createdAt: 1 }).limit(500).lean();

  const unreadKey = role === "tenant" ? "unreadTenant" : "unreadLandlord";
  if (convo[unreadKey] > 0) await Conversation.updateOne({ _id: convo._id }, { $set: { [unreadKey]: 0 } });

  return {
    messages: messages.map((m) => ({
      id: String(m._id),
      body: m.body,
      mine: String(m.sender) === String(user._id),
      flagged: m.flagged && m.flagReason !== "contact",
      kind: m.kind ?? "text",
      createdAt: new Date(m.createdAt).toISOString(),
    })),
  };
});

const Body = z.object({ body: z.string().trim().min(1).max(2000) });

export const POST = handler(async (req, ctx: RouteContext<"/api/conversations/[id]/messages">) => {
  const { id } = await ctx.params;
  const user = await authed();
  const { convo, role } = await loadConversation(id, user);
  const { body } = await parseBody(req, Body);

  const flag = flagMessage(body, !!convo.agent);
  const msg = await Message.create({ conversation: convo._id, sender: user._id, body, ...flag });
  const flagged = flag.flagged && flag.flagReason !== "contact";

  const otherKey = role === "tenant" ? "unreadLandlord" : "unreadTenant";
  const wasUnread = convo[otherKey] > 0;
  convo.lastMessage = body;
  convo.lastMessageAt = new Date();
  convo[otherKey] += 1;
  if (role === "landlord" && convo.status === "new") convo.status = "contacted";
  await convo.save();

  if (!wasUnread) {
    await Notification.create({
      user: role === "tenant" ? managerOf(convo) : convo.tenant,
      audience: role === "tenant" ? managerMode(convo) : "tenant",
      kind: "message",
      title: `New message from ${user.name || (role === "tenant" ? "a tenant" : convo.agent ? "the agent" : "the owner")}`,
      body: body.slice(0, 140),
      link: `/messages/${convo._id}`,
    });
  }

  return {
    message: { id: String(msg._id), body, mine: true, flagged, kind: "text", createdAt: msg.createdAt.toISOString() },
  };
});
