import "server-only";
import type { Types } from "mongoose";
import { plainFee } from "./fees";
import { Conversation, Listing, Message, Notification } from "./models";
import { managerMode, managerOf, sameId, type AgreementRole } from "./roles-on-record";

type Id = Types.ObjectId | string;

type ContactTarget = { _id: Id; owner: Id; agent?: Id | null; agentFee?: unknown };

/**
 * The tenant's conversation about a listing with whoever handles it now, created if this is their first
 * contact. With an agent, the charge shown at this moment is kept on the conversation.
 */
export async function ensureConversation(listing: ContactTarget, tenantId: Id, leadForm?: Record<string, unknown>) {
  const key = { listing: listing._id, tenant: tenantId, agent: listing.agent ?? null };
  const existing = await Conversation.findOne(key);
  if (existing) return existing;
  try {
    const convo = await Conversation.create({ ...key, landlord: listing.owner, feeQuote: listing.agent ? plainFee(listing.agentFee) : null, ...(leadForm ? { leadForm } : {}) });
    await Listing.updateOne({ _id: listing._id }, { $inc: { "stats.leads": 1 } });
    return convo;
  } catch (err) {
    // Created concurrently by another request (unique index on listing + tenant + agent).
    const winner = await Conversation.findOne(key);
    if (winner) return winner;
    throw err;
  }
}

/**
 * Records an event (viewing booked, agreement signed…) in the chat and notifies the other person.
 * `actor` is the person who caused it; the other participant gets the unread count and notification.
 * The "landlord" side of a chat is whoever handles it: the agent where there is one.
 */
export async function postEvent(
  conversationId: Id,
  actor: { id: Id; role: "tenant" | "landlord" },
  body: string,
  notify: { title: string; link: string; kind: string },
) {
  const convo = await Conversation.findById(conversationId);
  if (!convo) return;
  await Message.create({ conversation: convo._id, sender: actor.id, body, kind: "system" });
  const otherKey = actor.role === "tenant" ? "unreadLandlord" : "unreadTenant";
  convo.lastMessage = body;
  convo.lastMessageAt = new Date();
  convo[otherKey] += 1;
  await convo.save();
  await Notification.create({
    user: actor.role === "tenant" ? managerOf(convo) : convo.tenant,
    audience: actor.role === "tenant" ? managerMode(convo) : "tenant",
    kind: notify.kind,
    title: notify.title,
    body: body.slice(0, 140),
    link: notify.link,
  });
}

type AgreementParties = { _id: Id; landlord: Id; tenant?: Id | null; agent?: Id | null; conversation?: Id | null };

/**
 * Tells everyone else on an agreement what just happened. Without an agent that is the other signer,
 * through their chat. With an agent there are three people, and the owner is not in the chat.
 * `actor` is null for events ToLet Dhaka causes.
 */
export async function agreementEvent(a: AgreementParties, actor: { id: Id; role: AgreementRole } | null, text: string, title: string) {
  if (!a.tenant) return;
  const link = `/agreements/${a._id}`;
  const notice = (user: Id, audience: AgreementRole) => Notification.create({ user, audience, kind: "agreement", title, body: text.slice(0, 200), link });

  if (!a.agent) {
    const side = actor?.role === "tenant" ? "tenant" : "landlord";
    if (a.conversation) await postEvent(a.conversation, { id: actor?.id ?? a.landlord, role: side }, text, { kind: "agreement", title, link });
    else await (side === "tenant" ? notice(a.landlord, "landlord") : notice(a.tenant, "tenant"));
    return;
  }

  if (a.conversation) {
    const convo = await Conversation.findById(a.conversation);
    if (convo) {
      await Message.create({ conversation: convo._id, sender: actor?.id ?? a.agent, body: text, kind: "system" });
      convo.lastMessage = text;
      convo.lastMessageAt = new Date();
      if (!sameId(actor?.id, a.tenant)) convo.unreadTenant += 1;
      if (!sameId(actor?.id, a.agent)) convo.unreadLandlord += 1;
      await convo.save();
    }
  }
  const everyone: [Id, AgreementRole][] = [[a.tenant, "tenant"], [a.agent, "agent"], [a.landlord, "landlord"]];
  for (const [user, role] of everyone) if (!sameId(user, actor?.id)) await notice(user, role);
}
