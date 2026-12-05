import "server-only";
import type { Types } from "mongoose";
import { Conversation, Listing, Message, Notification } from "./models";

type Id = Types.ObjectId | string;

/** The tenant's conversation about a listing, created if this is their first contact. */
export async function ensureConversation(listing: { _id: Id; owner: Id }, tenantId: Id) {
  const existing = await Conversation.findOne({ listing: listing._id, tenant: tenantId });
  if (existing) return existing;
  try {
    const convo = await Conversation.create({ listing: listing._id, tenant: tenantId, landlord: listing.owner });
    await Listing.updateOne({ _id: listing._id }, { $inc: { "stats.leads": 1 } });
    return convo;
  } catch {
    // Created concurrently by another request (unique index on listing + tenant).
    return (await Conversation.findOne({ listing: listing._id, tenant: tenantId }))!;
  }
}

/**
 * Records an event (viewing booked, agreement signed…) in the chat and notifies the other person.
 * `actor` is the person who caused it; the other participant gets the unread count and notification.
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
    user: actor.role === "tenant" ? convo.landlord : convo.tenant,
    audience: actor.role === "tenant" ? "landlord" : "tenant",
    kind: notify.kind,
    title: notify.title,
    body: body.slice(0, 140),
    link: notify.link,
  });
}
